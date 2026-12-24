
/* =========================================================
   Porównaj folder z pokazem: np. zdjęcia i filmy zebrane z Messengera —
   które już są w pokazie (choć mają inną nazwę i są zmniejszone), a które są nowe.
   Porównanie po wyglądzie (odcisk obrazu), dla filmów także po długości.
   ========================================================= */
const CMP = { stop: false, urls: [] };
const cmpBase = d => String(d).split(/[\\/]/).filter(Boolean).pop() || d;
async function cmpHash(x) {           // x: { file, name, kind, isHeic } albo element projektu
  if (x.kind === 'image') {
    const bmp = await decodeImage(x);
    try { const r = await thumbAndHash(bmp, bmp.width, bmp.height); r.w = bmp.width; r.h = bmp.height; return r; } finally { bmp.close && bmp.close(); }
  }
  return grabVideo(x.file, async (v, w, h, d) => { const q = await thumbAndHash(v, w, h); q.w = w; q.h = h; q.dur = isFinite(d) ? d : null; return q; });
}
// odcisk do porównania: 12×12 kolorów z miniatury, znormalizowany (porównanie = korelacja; odporne na zmniejszenie i kompresję)
const FPC = new Map();
async function fpBlob(blob) {
  const bmp = await createImageBitmap(blob);
  try {
    const c = document.createElement('canvas'); c.width = c.height = 48;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, 48, 48);
    const px = x.getImageData(0, 0, 48, 48).data, v = new Float32Array(432);
    for (let y = 0; y < 48; y++) for (let xx = 0; xx < 48; xx++) { const i = (y * 48 + xx) * 4, j = ((y >> 2) * 12 + (xx >> 2)) * 3; v[j] += px[i]; v[j + 1] += px[i + 1]; v[j + 2] += px[i + 2]; }
    for (let ch = 0; ch < 3; ch++) {
      let m = 0; for (let k = ch; k < 432; k += 3) m += v[k]; m /= 144;
      let n = 0; for (let k = ch; k < 432; k += 3) { v[k] -= m; n += v[k] * v[k]; }
      n = Math.sqrt(n) || 1; for (let k = ch; k < 432; k += 3) v[k] /= n;
    }
    return v;
  } finally { bmp.close && bmp.close(); }
}
const fpSim = (a, b) => { let s = 0; for (let i = 0; i < 432; i++) s += a[i] * b[i]; return s / 3; };
async function fpItem(it) {
  if (FPC.has(it.key)) return FPC.get(it.key);
  let blob = null;
  if (it.thumbURL) { try { blob = await (await fetch(it.thumbURL)).blob(); } catch { } }
  if (!blob) blob = await idb.get('thumbs', it.key);
  if (!blob) { await analyze(it); blob = await idb.get('thumbs', it.key); }
  if (!blob) throw new Error('brak miniatury');
  const v = await fpBlob(blob); FPC.set(it.key, v); return v;
}
function cmpBest(r, kind, pool) {
  const ar = r.w && r.h ? r.w / r.h : 0;
  let best = null, bs = -2;
  for (const it of pool) {
    if (it.kind !== kind || !it._fp) continue;
    if (ar && it.dims && it.dims.w && it.dims.h) { const a2 = it.dims.w / it.dims.h; if (Math.abs(a2 - ar) / ar > 0.05 && Math.abs(1 / a2 - ar) / ar > 0.05) continue; }
    let sv = fpSim(r.fp, it._fp);
    if (kind === 'video') {
      const ok = r.dur && it.dur ? Math.abs(r.dur - it.dur) <= Math.max(1.5, r.dur * 0.03) : null;
      if (ok === false) continue;
      if (ok === true) sv += 0.03;
    }
    if (sv > bs || (sv === bs && best && !best.inShow && it.inShow)) { bs = sv; best = it; }
  }
  const pct = Math.max(0, Math.min(100, Math.round(bs * 100)));
  if (!best) return { st: 'new', pct: 0 };
  return { st: bs >= 0.97 ? 'same' : bs >= 0.9 ? 'maybe' : 'new', m: bs >= 0.9 ? best : null, pct };
}
function openCompare() {
  const b = openModal(); b.classList.add('wide');
  const fl = NF.folders.filter(f => items.some(it => it.source === f.name));
  b.innerHTML = `<h3>🔍 Porównaj folder z pokazem</h3>
    <p class="hint">Np. zdjęcia i filmy zebrane z Messengera od wszystkich. Program sprawdzi, które <b>już są w tym pokazie</b> — nawet gdy mają inną nazwę, są zmniejszone albo bez daty — a które są <b>nowe</b>. Porównuje wygląd zdjęć (a przy filmach także długość). Nic nie jest kasowane ani przenoszone.</p>
    <div class="row" style="flex-wrap:wrap">${NATIVE ? '<button class="btn small primary" id="cmpPick" type="button">📂 Wybierz folder z dysku…</button>' : '<span class="hint">Folder z dysku: tylko w programie na komputerze.</span>'}</div>
    ${fl.length > 1 ? `<div class="field"><span>…albo sprawdź folder, który już jest w pokazie, z resztą (powtórki między folderami):</span><div class="row" style="flex-wrap:wrap;gap:6px" id="cmpF"></div></div>` : ''}
    <p class="hint">Porównuję z pokazem „<b id="cmpPN"></b>” (${pl(items.length, 'plik', 'pliki', 'plików')}). Jeśli chcesz porównać z połączonym pokazem — najpierw go otwórz.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn small ghost" data-close>Zamknij</button></div>`;
  b.querySelector('#cmpPN').textContent = projName();
  const pk = b.querySelector('#cmpPick');
  if (pk) pk.onclick = async () => {
    const dir = await NATIVE.pickFolder(); if (!dir) return;
    if (NF.folders.some(f => f.dir === dir)) { const f = NF.folders.find(f => f.dir === dir); return runCompare({ folder: f.name }); }
    runCompare({ dir });
  };
  const F = b.querySelector('#cmpF');
  if (F) for (const f of fl) { const x = document.createElement('button'); x.type = 'button'; x.className = 'btn small'; x.textContent = '📁 ' + f.name; x.onclick = () => runCompare({ folder: f.name }); F.append(x); }
}
async function runCompare(src) {
  const b = openModal(); b.classList.add('wide');
  CMP.stop = false; for (const u of CMP.urls) URL.revokeObjectURL(u); CMP.urls = [];
  const title = src.dir ? cmpBase(src.dir) : src.folder;
  b.innerHTML = `<h3>🔍 Porównuję „<span></span>” z pokazem</h3><div class="xprog"><div class="bar"><i></i></div><span>Przygotowuję…</span></div><div class="row" style="justify-content:flex-end"><button class="btn small ghost" id="cmpStop" type="button">Przerwij</button></div>`;
  b.querySelector('h3 span').textContent = title;
  const bar = b.querySelector('.xprog i'), txt = b.querySelector('.xprog span');
  b.querySelector('#cmpStop').onclick = () => { CMP.stop = true; };
  // lista do sprawdzenia i pula do porównania
  let todo = [];
  if (src.dir) {
    let files; try { files = await window.__scanFolder(src.dir); } catch (e) { txt.textContent = e.message; return; }
    for (const f of files) { const ext = extOf(f.name), kind = IMG_EXT.has(ext) ? 'image' : VID_EXT.has(ext) ? 'video' : null; if (kind && !f.name.startsWith('.')) todo.push({ file: f, name: f.name, kind, isHeic: ext === 'heic' || ext === 'heif', key: f.name.toLowerCase() + '|' + f.size }); }
  } else todo = items.filter(it => it.source === src.folder && !it.live);
  const pool = items.filter(it => !it.live && (src.dir || it.source !== src.folder));
  const mine = src.dir ? [] : todo;
  const total = pool.length + todo.length; let done = 0;
  const tick = () => { done++; bar.style.width = (total ? done / total * 100 : 100) + '%'; txt.textContent = `Sprawdzam ${Math.min(done, total)} z ${total}…`; };
  const work = async (list, fn) => { let i = 0; await Promise.all([0, 1, 2].map(async () => { while (i < list.length && !CMP.stop) { const x = list[i++]; try { await fn(x); } catch { x._err = true; } tick(); } })); };
  await work([...pool, ...mine], async it => { it._fp = await fpItem(it); });
  const res = [];
  if (src.dir) await work(todo, async x => {
    if (byKey.has(x.key)) { const m = byKey.get(x.key); res.push({ x, st: 'same', m, pct: 100, exact: true, thumb: m.thumbURL }); return; }
    let r; try { r = await cmpHash(x); r.fp = await fpBlob(r.blob); } catch { res.push({ x, st: 'err' }); return; }
    const u = URL.createObjectURL(r.blob); CMP.urls.push(u);
    res.push({ x, ...cmpBest(r, x.kind, pool), thumb: u, dur: r.dur });
  });
  else for (const it of todo) {
    if (!it._fp) { res.push({ x: it, st: 'err' }); continue; }
    res.push({ x: it, ...cmpBest({ fp: it._fp, w: it.dims && it.dims.w, h: it.dims && it.dims.h, dur: it.dur }, it.kind, pool), thumb: it.thumbURL });
  }
  if (CMP.stop && !res.length) { closeModal(); return; }
  const ordr = { new: 0, maybe: 1, same: 2, err: 3 };
  res.sort((a, b2) => ordr[a.st] - ordr[b2.st] || a.x.name.localeCompare(b2.x.name, 'pl', { numeric: true }));
  for (const r of res) r.pick = r.st === 'new';
  showCompare(src, title, res, todo.length);
}
function showCompare(src, title, res, n) {
  const b = openModal(); b.classList.add('wide');
  const c = { new: 0, maybe: 0, same: 0, err: 0, sameOff: 0 };
  for (const r of res) { c[r.st]++; if (r.st === 'same' && r.m && !r.m.inShow) c.sameOff++; }
  let view = c.new ? 'new' : c.maybe ? 'maybe' : 'all';
  b.innerHTML = `<h3>🔍 „<span></span>” a pokaz</h3>
    <p class="cmpsum"></p>
    <div class="chips" id="cmpTabs"></div>
    <div class="cmpgrid" id="cmpG"></div>
    <p class="hint" id="cmpH"></p>
    <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><span class="row" style="gap:6px;flex-wrap:wrap" id="cmpAct"></span><button class="btn small ghost" data-close>Zamknij</button></div>`;
  b.querySelector('h3 span').textContent = title;
  b.querySelector('.cmpsum').innerHTML = `Sprawdzono ${pl(n, 'plik', 'pliki', 'plików')}${res.length < n ? ` (przerwano po ${res.length})` : ''}: <b class="g">nowe: ${c.new}</b> · <b class="y">podobne — sprawdź: ${c.maybe}</b> · <b>już są: ${c.same}</b>${c.sameOff ? ` (w tym ${c.sameOff} poza pokazem)` : ''}${c.err ? ` · nie udało się otworzyć: ${c.err}` : ''}`;
  const G = b.querySelector('#cmpG'), T = b.querySelector('#cmpTabs'), A = b.querySelector('#cmpAct');
  const lab = r => r.st === 'new' ? 'Nowe — nie ma go w pokazie' : r.st === 'err' ? 'Nie udało się otworzyć' : r.exact ? 'Ten sam plik już jest' : r.st === 'same' ? `Już jest${r.m && !r.m.inShow ? ' (poza pokazem)' : ''} · ${r.pct}%` : `Podobne w ${r.pct}% — sprawdź`;
  const picked = () => res.filter(r => r.pick);
  const tabs = () => {
    T.innerHTML = '';
    for (const [k, l, cnt] of [['new', 'Nowe', c.new], ['maybe', 'Podobne — sprawdź', c.maybe], ['same', 'Już są', c.same], ['all', 'Wszystkie', res.length]]) {
      if (!cnt && k !== 'all') continue;
      const x = document.createElement('button'); x.className = 'chip'; x.type = 'button'; x.setAttribute('aria-pressed', view === k); x.innerHTML = `${l}<span class="n">${cnt}</span>`;
      x.onclick = () => { view = k; tabs(); grid(); }; T.append(x);
    }
  };
  const grid = () => {
    G.innerHTML = '';
    const L = res.filter(r => view === 'all' || r.st === view);
    for (const r of L.slice(0, 400)) {
      const d = document.createElement('label'); d.className = 'cmpc ' + r.st;
      d.innerHTML = `<div class="cmpi"><span class="ci"><img alt=""><small>${src.dir ? 'z folderu' : 'ten plik'}</small></span>${r.m ? '<span class="ci"><img alt=""><small>w pokazie</small></span>' : ''}</div>
        <div class="cmpt"><input type="checkbox"${r.st === 'err' ? ' disabled' : ''}><span><b></b><small></small></span></div>`;
      const im = d.querySelectorAll('img');
      if (r.thumb) im[0].src = r.thumb; else im[0].replaceWith(Object.assign(document.createElement('i'), { textContent: r.x.kind === 'video' ? '▶' : '…' }));
      if (r.m) { if (r.m.thumbURL) im[1].src = r.m.thumbURL; d.querySelectorAll('.ci')[1].title = `${r.m.name}\n${fmtFull(r.m.t)}${r.m.inShow ? '' : '\npoza pokazem'}`; }
      d.querySelector('b').textContent = lab(r); d.querySelector('.cmpt small').textContent = r.x.name;
      const cb = d.querySelector('input'); cb.checked = !!r.pick; cb.onchange = () => { r.pick = cb.checked; acts(); };
      if (r.m) d.querySelectorAll('.ci')[1].onclick = e => { e.preventDefault(); closeModal(); filter = 'all'; FF.f = ''; query = ''; renderTimeline(); Drawer.open(r.m.key); const t = tiles.get(r.m.key); if (t) t.scrollIntoView({ block: 'center' }); };
      G.append(d);
    }
    if (L.length > 400) G.insertAdjacentHTML('beforeend', `<p class="hint">…i ${L.length - 400} więcej.</p>`);
    if (!L.length) G.innerHTML = '<p class="hint">Nic w tym widoku.</p>';
  };
  const acts = () => {
    A.innerHTML = ''; const P = picked();
    b.querySelector('#cmpH').textContent = src.dir
      ? 'Zaznaczone = do dodania. Domyślnie zaznaczone są tylko nowe; przy „Podobne — sprawdź” porównaj miniatury i zaznacz, jeśli to jednak inne zdjęcie. Kliknięcie miniatury „w pokazie” pokaże ten plik w siatce.'
      : 'Zaznaczone = zostają w pokazie. Odznaczone powtórki możesz jednym kliknięciem schować z pokazu (nic nie jest kasowane).';
    if (src.dir) {
      const add = document.createElement('button'); add.className = 'btn small primary'; add.type = 'button'; add.textContent = `➕ Dodaj do pokazu zaznaczone (${P.length})`; add.disabled = !P.length;
      add.onclick = async () => {
        add.disabled = true; add.textContent = 'Dodaję…';
        const skip = res.filter(r => !r.pick && !r.exact).map(r => r.x.key);
        const ok = await window.__loadNativeFolder(src.dir); if (!ok) { acts(); return; }
        for (const k of skip) if (byKey.has(k)) ov(k).hidden = true;
        saveO(); refresh(); closeModal();
        toast(`Dodano folder „${title}”: w pokazie ${P.length} nowych, powtórki (${skip.length}) są w „Poza pokazem”. Pliki bez daty sprawdź w „Do sprawdzenia”.`, 9000);
      };
      A.append(add);
      if (NATIVE) {
        const cp = document.createElement('button'); cp.className = 'btn small'; cp.type = 'button'; cp.textContent = `📁 Skopiuj zaznaczone do osobnego folderu`; cp.disabled = !P.length;
        cp.onclick = async () => {
          const dest0 = await NATIVE.pickFolder(); if (!dest0) return;
          const dest = dest0 + (NATIVE.platform === 'win32' ? '\\' : '/') + `Nowe z „${title.replace(/[\\/:*?"<>|]/g, '')}”`;
          const files = P.map(r => ({ src: r.x.file.fullPath, name: r.x.name, dir: '', mtime: r.x.file.lastModified }));
          const rr = await (await fetch(`/native/ordercopy?t=${NATIVE.token}`, { method: 'POST', body: JSON.stringify({ dest, files }) })).json();
          if (!rr.ok) { toast(rr.err || 'Nie udało się skopiować.'); return; }
          cp.disabled = true;
          const iv = setInterval(async () => {
            const st = await (await fetch(`/native/ordercopystatus?t=${NATIVE.token}`)).json();
            cp.textContent = st.state === 'running' ? `Kopiuję ${st.done} z ${st.total}…` : st.state === 'done' ? `✓ Skopiowano ${st.total}` : 'Błąd kopiowania';
            if (st.state !== 'running') { clearInterval(iv); if (st.state === 'done') { const sh = document.createElement('button'); sh.className = 'btn small ghost'; sh.type = 'button'; sh.textContent = 'Pokaż w folderze'; sh.onclick = () => NATIVE.showItem(st.root); cp.after(sh); } }
          }, 500);
        };
        A.append(cp);
      }
    } else {
      const H = res.filter(r => !r.pick && r.st !== 'err' && r.x.inShow);
      const h = document.createElement('button'); h.className = 'btn small primary'; h.type = 'button'; h.textContent = `Schowaj z pokazu odznaczone powtórki (${H.length})`; h.disabled = !H.length;
      h.onclick = () => { for (const r of H) { const o = ov(r.x.key); o.hidden = true; delete o.rej; } saveO(); refresh(); closeModal(); toast(`Schowano: ${H.length}. Są w „Poza pokazem”.`, 5000); };
      A.append(h);
    }
    const all = document.createElement('button'); all.className = 'btn small ghost'; all.type = 'button'; all.textContent = 'Zaznacz wszystkie w widoku';
    all.onclick = () => { for (const r of res) if ((view === 'all' || r.st === view) && r.st !== 'err') r.pick = true; grid(); acts(); };
    const none = document.createElement('button'); none.className = 'btn small ghost'; none.type = 'button'; none.textContent = 'Odznacz w widoku';
    none.onclick = () => { for (const r of res) if (view === 'all' || r.st === view) r.pick = false; grid(); acts(); };
    A.append(all, none);
  };
  tabs(); grid(); acts();
}
(() => {
  const ref = $('#importBtn2') || $('#addFiles'); if (!ref) return;
  const x = document.createElement('button'); x.className = 'btn small ghost'; x.id = 'cmpBtn'; x.type = 'button'; x.textContent = '🔍 Porównaj folder';
  x.title = 'Sprawdź, które zdjęcia i filmy z folderu (np. z Messengera) już są w pokazie, a które są nowe';
  x.onclick = openCompare; ref.after(x);
})();
// start
Hist.last = JSON.stringify(O);
bindSettings();
bindExtraSettings();
renderSidebar();
renderTimeline();
renderHeader();
renderReopen();
updUndoUI();
updMVUI();
updGReqUI();
updProjUI();
updGPUI();
for (const P of Picker.inst) Picker.render(P);
if (location.protocol === 'file:') $('#fileWarn').hidden = false;
Remote.init();
if (!NATIVE) offerRecovery();
