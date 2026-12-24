
/* =========================================================
   Wybieranie zdjęć: szerszy panel po prawej (całe zdjęcie), strzałki w siatce,
   oznaczenie „do odrzucenia”, z którego pokazu / folderu jest zdjęcie,
   wersje pokazu (np. „Dla rodziny”) z osobnym wyborem zdjęć.
   ========================================================= */

/* ---------- panel po prawej: przeciągana szerokość, całe zdjęcie ---------- */
function applyDW() { document.documentElement.style.setProperty('--dww', (Lay.dww || 380) + 'px'); }
const applyLay44 = applyLay;
applyLay = function () { applyLay44(); applyDW(); };
(() => {
  const g = document.createElement('div'); g.className = 'sbsplit'; g.id = 'splitD'; g.title = 'Przeciągnij, żeby poszerzyć panel (dwuklik — zwykła szerokość)';
  document.body.append(g);
  dragSplit(g, e => { Lay.dww = Math.round(Math.max(320, Math.min(innerWidth * 0.72, innerWidth - e.clientX))); }, () => { Lay.dww = 380; });
  applyDW();
})();
const drawerOpen44 = Drawer.open.bind(Drawer), drawerClose44 = Drawer.close.bind(Drawer);
Drawer.open = function (key) { document.body.classList.add('dw-on'); drawerOpen44(key); };
Drawer.close = function () { document.body.classList.remove('dw-on'); drawerClose44(); };

/* ---------- z którego pokazu / folderu ---------- */
const FF = { f: '', sig: '', lab: new Map() };
const FCOL = ['#7FB3D5', '#E8A87C', '#A3C9A8', '#C39BD3', '#F7DC6F', '#F1948A'];
function foldLabels() {
  const sig = NF.folders.map(f => f.dir).join('|') + '#' + JSON.stringify(S.mergeFrom || {}) + '#' + projList().length;
  if (FF.sig === sig) return FF.lab;
  FF.sig = sig; FF.lab = new Map();
  let others = null;
  NF.folders.forEach((f, i) => {
    let name = (S.mergeFrom || {})[f.name];
    if (!name) {
      if (!others) others = projList().filter(p => p.id !== PROJ && !p.der).map(p => ({ p, fs: projGet(p.id, 'folders', []) }));
      const c = others.filter(x => x.fs.some(y => y.dir === f.dir)).sort((a, b) => a.fs.length - b.fs.length)[0];
      name = c && c.fs.length < NF.folders.length ? c.p.name : f.name;
    }
    FF.lab.set(f.name, { name, folder: f.name, col: FCOL[i % FCOL.length] });
  });
  return FF.lab;
}
const multiFold = () => NF.folders.length > 1;
function updFoldFilter() {
  let sel = $('#foldFilter');
  if (!sel) {
    sel = document.createElement('select'); sel.id = 'foldFilter'; sel.setAttribute('aria-label', 'Z którego pokazu / folderu');
    sel.title = 'Pokaż tylko zdjęcia z jednego pokazu (folderu) — działa razem z filtrami, np. „Poza pokazem”';
    sel.onchange = () => { FF.f = sel.value; renderTimeline(); };
    const ref = $('#srcFilter'); if (ref) ref.after(sel); else return;
  }
  sel.hidden = !multiFold();
  if (!multiFold()) { if (FF.f) FF.f = ''; return; }
  const L = foldLabels(), cnt = new Map();
  for (const it of items) cnt.set(it.source, (cnt.get(it.source) || 0) + 1);
  const sig = [...L.values()].map(x => x.folder + ':' + x.name + ':' + (cnt.get(x.folder) || 0)).join('|') + '#' + FF.f;
  if (sel.dataset.sig !== sig) {
    sel.dataset.sig = sig;
    sel.replaceChildren(new Option('Wszystkie pokazy / foldery', ''));
    for (const x of L.values()) { const o = new Option(`● ${x.name} (${cnt.get(x.folder) || 0})`, x.folder); o.style.color = x.col; o.title = 'Folder: ' + x.folder; sel.append(o); }
    if (FF.f && !L.has(FF.f)) FF.f = '';
    sel.value = FF.f;
  }
  sel.classList.toggle('on', !!FF.f);
}

/* ---------- wersje pokazu (np. „Dla rodziny”) ---------- */
const vers = () => Array.isArray(S.vers) ? S.vers : [];
// w wersji: 0 = pokaż (choć w głównym ukryte), 1 = bez tego zdjęcia, brak = jak w pokazie głównym
function verIn(it, vid) { const x = ((O[it.key] || {}).vx || {})[vid]; return x === 0 ? true : x === 1 ? false : !!it.inShow; }
function verSet(it, vid, want) {
  const o = ov(it.key), vx = { ...(o.vx || {}) };
  if (want === !!it.inShow) delete vx[vid]; else vx[vid] = want ? 0 : 1;
  o.vx = Object.keys(vx).length ? vx : undefined; cleanOv(it.key); saveO();
}
const verShort = v => v.name.length > 14 ? v.name.slice(0, 13) + '…' : v.name;
function rejToggle(it) { const o = ov(it.key); o.rej = o.rej ? undefined : true; cleanOv(it.key); saveO(); return !!(O[it.key] || {}).rej; }

/* ---------- kafelki: oznaczenia ---------- */
const markTile44 = markTile;
markTile = function (it) {
  markTile44(it);
  const t = tiles.get(it.key); if (!t) return;
  const o = O[it.key] || {}, cap = t.querySelector('.cap');
  t.classList.toggle('rej', !!o.rej);
  const add = [];
  if (o.rej) add.push('<span class="b rj" title="Wstępnie do odrzucenia — jeszcze jest w pokazie">✕ do odrzucenia?</span>');
  for (const v of vers()) {
    const inV = verIn(it, v.id);
    if (!inV && it.inShow) add.push(`<span class="b vx" title="Nie będzie w pokazie „${v.name.replace(/"/g, '')}”">✕ ${verShort(v).replace(/</g, '')}</span>`);
    else if (inV && !it.inShow) add.push(`<span class="b vin" title="Będzie w pokazie „${v.name.replace(/"/g, '')}”, choć w głównym nie">+ ${verShort(v).replace(/</g, '')}</span>`);
  }
  if (add.length && cap) cap.insertAdjacentHTML('beforeend', add.join(''));
  let fl = t.querySelector('.fsl');
  if (multiFold()) {
    const x = foldLabels().get(it.source);
    if (x) { if (!fl) { fl = document.createElement('span'); fl.className = 'fsl'; t.append(fl); } fl.textContent = x.name; fl.style.setProperty('--fc', x.col); fl.title = 'Z pokazu: ' + x.name + ' · folder: ' + x.folder; }
  } else if (fl) fl.remove();
};

/* ---------- filtry: do odrzucenia, wersje, folder ---------- */
const passes44 = passes;
passes = function (it) {
  if (!passes44(it)) return false;
  if (FF.f && it.source !== FF.f) return false;
  if (filter === 'rej') return !!(O[it.key] || {}).rej;
  if (filter.startsWith('vin:')) return verIn(it, filter.slice(4));
  if (filter.startsWith('vout:')) return !verIn(it, filter.slice(5));
  return true;
};
const renderChips44 = renderChips;
renderChips = function () {
  updFoldFilter();
  if (filter.startsWith('v') && !vers().some(v => filter.slice(filter.indexOf(':') + 1) === v.id)) filter = 'all';
  const o0 = order; if (FF.f) order = order.filter(it => it.source === FF.f);
  try {
    renderChips44();
    const box = $('#chips'), src = order;
    const chip = (k, label, n, cls) => {
      if (!n && filter !== k) return;
      const b = document.createElement('button'); b.className = 'chip' + (cls ? ' ' + cls : '');
      b.setAttribute('aria-pressed', filter === k); b.innerHTML = `${label}<span class="n">${n}</span>`;
      b.onclick = () => { filter = k; renderTimeline(); };
      box.append(b);
    };
    chip('rej', '✕ Do odrzucenia?', src.filter(it => (O[it.key] || {}).rej).length, 'rjc');
    for (const v of vers()) {
      let a = 0, b = 0; for (const it of src) { if (verIn(it, v.id)) a++; else if (it.inShow) b++; }
      chip('vin:' + v.id, '🏠 ' + v.name.replace(/</g, ''), a, 'vc');
      chip('vout:' + v.id, 'bez: ' + v.name.replace(/</g, ''), b, 'vc');
    }
    // podpowiedź i przyciski przy „Do odrzucenia”
    const n = $('#notice');
    if (filter === 'rej') {
      const L = src.filter(it => (O[it.key] || {}).rej);
      n.hidden = false; n.innerHTML = '';
      const p = document.createElement('span');
      p.textContent = L.length ? `Wstępnie do odrzucenia: ${L.length}. Nadal są w pokazie. Przejrzyjcie je razem: „Szybki przegląd” → H — usuń z pokazu, X — zostaw (zdejmij oznaczenie).` : 'Nic nie jest oznaczone do odrzucenia. Oznaczasz klawiszem X (w siatce albo w Szybkim przeglądzie).';
      n.append(p);
      if (L.length) {
        const r = document.createElement('button'); r.className = 'btn small'; r.textContent = '▶ Przejrzyj razem'; r.onclick = () => Review.open(L[0].key);
        const h = document.createElement('button'); h.className = 'btn small'; h.textContent = `Usuń wszystkie ${L.length} z pokazu`;
        h.onclick = () => { if (!confirm(`Usunąć z pokazu ${pl(L.length, 'oznaczony plik', 'oznaczone pliki', 'oznaczonych plików')}? Nic nie jest kasowane z dysku — przywrócisz je w „Poza pokazem”.`)) return; for (const it of L) { const o = ov(it.key); o.hidden = true; delete o.rej; } saveO(); refresh(); toast(`Usunięto z pokazu: ${L.length}.`); };
        const z = document.createElement('button'); z.className = 'btn small ghost'; z.textContent = 'Zdejmij wszystkie oznaczenia';
        z.onclick = () => { if (!confirm('Zdjąć oznaczenie „do odrzucenia” ze wszystkich plików w tym widoku?')) return; for (const it of L) { delete ov(it.key).rej; cleanOv(it.key); } saveO(); refresh(); };
        n.append(r, h, z);
      }
    } else if (filter.startsWith('vin:') || filter.startsWith('vout:')) {
      const v = vers().find(x => x.id === filter.slice(filter.indexOf(':') + 1));
      if (v) {
        n.hidden = false; n.innerHTML = '';
        const p = document.createElement('span');
        p.textContent = filter.startsWith('vin:') ? `Tak będzie wyglądał pokaz „${v.name}”. Klawisz W (albo przycisk w panelu) — zdjęcie ma być / nie być w tej wersji.` : `Zdjęcia, których nie będzie w pokazie „${v.name}” (w głównym są). W — przywróć do tej wersji.`;
        const m = document.createElement('button'); m.className = 'btn small'; m.textContent = '🏠 Wersje pokazu…'; m.onclick = openVersions;
        n.append(p, m);
      }
    }
  } finally { order = o0; }
};

/* ---------- panel po prawej: oznaczenia, pochodzenie, całe zdjęcie ---------- */
const drawerRender44 = Drawer.render.bind(Drawer);
Drawer.render = function () {
  drawerRender44();
  const it = byKey.get(this.key), d = $('#drawer'); if (!it || !d || !d.firstElementChild) return;
  const o = O[it.key] || {};
  // szerzej / węziej
  const top = d.querySelector('.dw-top');
  if (top && !top.querySelector('[data-w]')) {
    const wide = (Lay.dww || 380) > 520;
    const b = document.createElement('button'); b.className = 'btn small ghost'; b.dataset.w = '1'; b.textContent = wide ? '⇥ Węziej' : '⇤ Szerzej';
    b.title = 'Możesz też przeciągnąć lewą krawędź panelu';
    b.onclick = e => { e.stopPropagation(); Lay.dww = wide ? 380 : Math.round(Math.min(innerWidth * 0.6, Math.max(640, innerWidth * 0.45))); applyLay(); LSG.set('layout', Lay); Drawer.render(); };
    const x = top.querySelector('[data-a=close]'); const wrap = document.createElement('span'); wrap.className = 'row'; wrap.style.gap = '6px';
    if (x) { x.before(wrap); wrap.append(b, x); } else top.append(b);
  }
  // pełne zdjęcie zamiast małej miniatury
  const pv = d.querySelector('.dw-prev');
  if (pv && it.kind === 'image') {
    const key = it.key;
    displayURL(it).then(u => {
      if (Drawer.key !== key) return;
      const im = d.querySelector('.dw-prev img'); if (!im) return;
      const n = new Image(); n.onload = () => { if (Drawer.key === key && im.isConnected) im.src = u; }; n.src = u;
    }).catch(() => { });
  }
  if (pv && it.inShow === false) pv.classList.add('offp');
  // oznaczenia
  const sec = document.createElement('div'); sec.className = 'dmark';
  const L = multiFold() ? foldLabels().get(it.source) : null;
  sec.innerHTML = `${L ? `<div class="dsrc"><i style="background:${L.col}"></i><span>Z pokazu: <b></b></span></div>` : ''}
    <div class="row" style="flex-wrap:wrap;gap:6px">
      <button class="btn small${o.rej ? ' on rjon' : ''}" data-m="rej" type="button">${o.rej ? '✕ Do odrzucenia (X — zdejmij)' : '✕? Oznacz do odrzucenia (X)'}</button>
      ${vers().map((v, i) => `<button class="btn small${verIn(it, v.id) ? ' on' : ''}" data-m="v" data-v="${v.id}" type="button">${verIn(it, v.id) ? '✓' : '✕'} 🏠 <span></span>${i === 0 ? ' (W)' : ''}</button>`).join('')}
      ${vers().length ? '' : '<button class="btn small ghost" data-m="ver" type="button">🏠 Druga wersja pokazu (np. dla rodziny)…</button>'}
    </div>
    <small class="hint">Strzałki ← → ↑ ↓ — kolejne pliki · H — w pokazie / poza · U — ulubione · X — do odrzucenia${vers().length ? ` · W — „${vers()[0].name.replace(/</g, '')}”` : ''} · Enter — Szybki przegląd</small>`;
  if (L) { sec.querySelector('.dsrc b').textContent = L.name; sec.querySelector('.dsrc span').title = 'Folder: ' + L.folder; }
  sec.querySelectorAll('[data-m=v]').forEach((b, i) => { b.querySelector('span').textContent = `W pokazie „${vers()[i].name}”`; });
  sec.onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return; e.stopPropagation();
    if (b.dataset.m === 'rej') gridAct('x', it);
    else if (b.dataset.m === 'v') { verSet(it, b.dataset.v, !verIn(it, b.dataset.v)); refresh(); Drawer.render(); }
    else if (b.dataset.m === 'ver') openVersions();
  };
  const nm = d.querySelector('.dw-name'); if (nm) nm.after(sec); else d.firstElementChild.append(sec);
};

/* ---------- strzałki w siatce ---------- */
function visTiles() { return [...$('#timeline').querySelectorAll('.tile')].filter(t => t.getClientRects().length); }
function selTile(t) {
  if (!t) return;
  Drawer.open(t.dataset.key);
  const r = t.getBoundingClientRect(), m = $('#main').getBoundingClientRect(), tb = $('#toolbar'), th = tb && !tb.hidden ? tb.getBoundingClientRect().bottom : m.top;
  if (r.top < Math.max(m.top, th) + 4 || r.bottom > m.bottom - 4) t.scrollIntoView({ block: 'center' });
}
function curTileIdx(L) {
  if (!Drawer.key) return -1;
  let i = L.findIndex(t => t.dataset.key === Drawer.key); if (i >= 0) return i;
  // zaznaczony plik zniknął z widoku (np. przywrócony z „Poza pokazem”) — najbliższy następny
  const cur = byKey.get(Drawer.key), ci = cur ? order.indexOf(cur) : -1; if (ci < 0) return -1;
  const pos = new Map(order.map((x, j) => [x.key, j]));
  i = L.findIndex(t => (pos.get(t.dataset.key) ?? -1) > ci);
  return i < 0 ? L.length - 1 : i - 0.5;
}
function gridMove(k) {
  const L = visTiles(); if (!L.length) return;
  let i = curTileIdx(L);
  if (i < 0) { const m = $('#main').getBoundingClientRect(); selTile(L.find(t => t.getBoundingClientRect().bottom > m.top + 60) || L[0]); return; }
  if (i % 1) { selTile(L[k === 'ArrowLeft' || k === 'ArrowUp' ? Math.floor(i) : Math.ceil(i)] || L[L.length - 1]); return; }
  if (k === 'ArrowRight') return selTile(L[Math.min(L.length - 1, i + 1)]);
  if (k === 'ArrowLeft') return selTile(L[Math.max(0, i - 1)]);
  if (k === 'Home') return selTile(L[0]);
  if (k === 'End') return selTile(L[L.length - 1]);
  const r0 = L[i].getBoundingClientRect(), cx = r0.left + r0.width / 2, down = k === 'ArrowDown' || k === 'PageDown';
  const rows = new Map(); for (const t of L) { const r = t.getBoundingClientRect(), y = Math.round(r.top); if (!rows.has(y)) rows.set(y, []); rows.get(y).push([t, r]); }
  const ys = [...rows.keys()].sort((a, b) => a - b), yi = ys.indexOf(Math.round(r0.top));
  const step = k.startsWith('Page') ? Math.max(1, Math.floor($('#main').clientHeight / (r0.height + 8)) - 1) : 1;
  const ny = ys[Math.max(0, Math.min(ys.length - 1, yi + (down ? step : -step)))];
  if (ny == null || ny === ys[yi]) return;
  const row = rows.get(ny); let best = row[0];
  for (const x of row) if (Math.abs(x[1].left + x[1].width / 2 - cx) < Math.abs(best[1].left + best[1].width / 2 - cx)) best = x;
  selTile(best[0]);
}
// H / U / X / W na zaznaczonym kafelku; jeśli plik znika z filtra — zaznacz następny
function gridAct(k, it) {
  it = it || byKey.get(Drawer.key); if (!it) return;
  const L = visTiles(), i = L.findIndex(t => t.dataset.key === it.key), nxt = L[i + 1] || L[i - 1];
  if (k === 'h') {
    const x = ov(it.key); x.hidden = it.inShow ? true : false; if (x.hidden) delete x.rej; saveO(); refresh();
    toast(x.hidden ? 'Poza pokazem (H — przywróć)' : 'Przywrócono do pokazu', 1200);
  } else if (k === 'u') toggleFav(it);
  else if (k === 'x') { const on = rejToggle(it); refresh(); toast(on ? '✕ Oznaczone do odrzucenia — nadal jest w pokazie' : 'Zdjęto oznaczenie', 1300); }
  else if (k === 'w') {
    const v = vers()[0]; if (!v) { toast('Najpierw utwórz wersję pokazu (np. „Dla rodziny”) — przycisk 🏠 Wersje.', 4000); return; }
    const now = !verIn(it, v.id); verSet(it, v.id, now); refresh(); toast(now ? `✓ Będzie w „${v.name}”` : `✕ Bez tego w „${v.name}”`, 1300);
  }
  if (Drawer.key === it.key) {
    if (!passes(it) && nxt) selTile(tiles.get(nxt.dataset.key) && nxt.isConnected ? nxt : visTiles()[Math.min(i, visTiles().length - 1)]);
    else Drawer.render();
  }
}
document.addEventListener('keydown', e => {
  if (Show.on || Review.on || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$('#modal').hidden || document.querySelector('.zv') || document.body.classList.contains('console-on')) return;
  const f = e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
  if (f && f.type === 'range') f.blur(); else if (f && f.getClientRects().length) return;
  if ($('#toolbar').hidden) return;
  const k = e.key;
  if (/^(Arrow(Left|Right|Up|Down)|Page(Up|Down)|Home|End)$/.test(k)) { e.preventDefault(); gridMove(k); return; }
  if (!Drawer.key) return;
  const lk = k.toLowerCase();
  if (['h', 'u', 'x', 'w'].includes(lk)) { e.preventDefault(); gridAct(lk); }
  else if (k === 'Enter' && !(e.target && e.target.closest && e.target.closest('button'))) { e.preventDefault(); Review.open(Drawer.key); }
});

/* ---------- Szybki przegląd: X i W, oznaczenia ---------- */
const rvBadges44 = Review.badges.bind(Review);
Review.badges = function () {
  rvBadges44();
  const it = this.cur(); if (!it) return;
  const o = O[it.key] || {}, b = [];
  if (o.rej) b.push('<span class="rvb rj">✕ do odrzucenia?</span>');
  for (const v of vers()) { const inV = verIn(it, v.id); if (inV !== !!it.inShow || vers().length) b.push(`<span class="rvb ${inV ? 'vin' : 'vx'}">${inV ? '✓' : '✕'} ${v.name.replace(/</g, '')}</span>`); }
  const L = multiFold() && foldLabels().get(it.source);
  if (L) b.unshift(`<span class="rvb" style="border-color:${L.col};color:${L.col}">● ${L.name.replace(/</g, '')}</span>`);
  $('#rvBadges').insertAdjacentHTML('beforeend', b.join(''));
  const vb = $('#rvVer'); if (vb) { const v = vers()[0]; vb.hidden = !v; if (v) vb.textContent = `🏠 ${verShort(v)} (W)`; }
};
const rvHide44 = Review.hide.bind(Review);
Review.hide = function () { rvHide44(); const it = this.cur(); if (it && !it.inShow && (O[it.key] || {}).rej) { delete O[it.key].rej; cleanOv(it.key); saveO(); markTile(it); this.badges(); } };
Review.rej = function () { const it = this.cur(); if (!it) return; const on = rejToggle(it); markTile(it); this.badges(); this.dirty = true; toast(on ? '✕ Oznaczone do odrzucenia' : 'Zostaje — zdjęto oznaczenie', 1200); };
Review.ver = function () {
  const it = this.cur(), v = vers()[0]; if (!it) return;
  if (!v) { toast('Najpierw utwórz wersję pokazu (🏠 Wersje).', 3000); return; }
  const now = !verIn(it, v.id); verSet(it, v.id, now); markTile(it); this.badges(); this.dirty = true; toast(now ? `✓ Będzie w „${v.name}”` : `✕ Bez tego w „${v.name}”`, 1200);
};
window.addEventListener('keydown', e => {
  if (!Review.on || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  if (k === 'x') { e.preventDefault(); e.stopImmediatePropagation(); Review.rej(); }
  else if (k === 'w') { e.preventDefault(); e.stopImmediatePropagation(); Review.ver(); }
}, true);
(() => {
  const h = $('#rvHide'); if (!h) return;
  const x = document.createElement('button'); x.className = 'btn small'; x.id = 'rvRej'; x.textContent = '✕? Do odrzucenia (X)'; x.onclick = () => Review.rej();
  const w = document.createElement('button'); w.className = 'btn small'; w.id = 'rvVer'; w.hidden = true; w.onclick = () => Review.ver();
  h.after(x, w);
})();

/* ---------- okno „Wersje pokazu” ---------- */
function verProj(v) { return v.pid && projList().find(p => p.id === v.pid); }
async function verMakeProject(v) {
  const list = projList();
  let id = verProj(v) ? v.pid : null, isNew = !id;
  if (isNew) id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const pre = `pw.p_${id}.`, mainName = projName();
  // zdjęcia: ukryte / pokazane wg wersji; reszta poprawek (godziny, obroty, kadry, napisy…) jak w głównym
  const O2 = {};
  for (const [k, x] of Object.entries(O)) { const y = { ...x }; delete y.vx; delete y.rej; O2[k] = y; }
  for (const it of items) {
    const inV = verIn(it, v.id), y = O2[it.key] || (O2[it.key] = {});
    if (inV) { if (!it.inShow) y.hidden = false; else delete y.hidden; } else y.hidden = true;
    if (!Object.keys(y).length) delete O2[it.key];
  }
  try {
    if (isNew) {
      const S2 = JSON.parse(JSON.stringify(S)); delete S2.vers; delete S2.mergeInit;
      localStorage.setItem(pre + 'settings', JSON.stringify(S2));
      list.push({ id, name: `${mainName} — ${v.name}`.slice(0, 60), type: (list.find(p => p.id === PROJ) || {}).type || 'inne', created: Date.now(), der: PROJ, ver: v.id });
      LSG.set('projects', list);
      v.pid = id; saveS();
    } else {
      // ustawienia jak w głównym (części dnia, plansze, muzyka…), tytuł wersji zostaje
      const old = projGet(id, 'settings', {}), s2 = JSON.parse(JSON.stringify(S)); delete s2.vers; delete s2.mergeInit;
      if (old.names) s2.names = old.names;
      localStorage.setItem(pre + 'settings', JSON.stringify(s2));
    }
    localStorage.setItem(pre + 'overrides', JSON.stringify(O2));
    localStorage.setItem(pre + 'offsets', JSON.stringify(OFFS));
    localStorage.setItem(pre + 'folders', JSON.stringify(NF.folders));
    if (NF.musicFolder) localStorage.setItem(pre + 'musicFolder', JSON.stringify(NF.musicFolder));
    const gf = LS.get('guestFrom', null); if (gf) localStorage.setItem(pre + 'guestFrom', JSON.stringify(gf));
  } catch (e) { toast('Nie udało się zapisać: ' + (e.message || e)); return false; }
  for (const [k, x] of Object.entries(O)) if (x && x.voice) { try { const b = await idb.get('disp', `voice:${PROJ}:${k}`); if (b) await idb.put('disp', `voice:${id}:${k}`, b); } catch { } }
  return { id, isNew };
}
function openVersions() {
  const b = openModal(); b.classList.add('wide');
  const draw = () => {
    b.innerHTML = `<h3>🏠 Wersje pokazu</h3>
      <p class="hint">Te same zdjęcia i filmy, ta sama kolejność i Twoje poprawki godzin — tylko inny wybór. Np. <b>„Dla rodziny”</b>: na start ma to samo co pokaz główny, a Ty oznaczasz, czego ma w nim nie być (klawisz <b>W</b> w siatce i w Szybkim przeglądzie albo przycisk w panelu po prawej). Możesz też dodać zdjęcie, którego w głównym nie ma.</p>
      <div class="verl" id="vrL"></div>
      <div class="row" style="flex-wrap:wrap"><input type="text" id="vrNew" maxlength="40" placeholder="Nazwa nowej wersji" value="${vers().length ? '' : 'Dla rodziny'}" style="flex:1;min-width:200px"><button class="btn small primary" id="vrAdd" type="button">+ Dodaj wersję</button></div>
      <p class="hint">Najpierw ułóż godziny w pokazie głównym. Potem <b>„Utwórz pokaz”</b> zrobi z wersji osobny pokaz do odtworzenia (np. u rodziny), a <b>„Zapisz po kolei”</b> skopiuje jej oryginalne pliki do folderu, ponumerowane w kolejności pokazu — gotowe do wgrania na Dysk Google. Po zmianach w głównym kliknij „Aktualizuj pokaz”.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn small" data-close>Zamknij</button></div>`;
    const L = b.querySelector('#vrL');
    for (const v of vers()) {
      let a = 0, x = 0, plus = 0; for (const it of items) { const iv = verIn(it, v.id); if (iv) a++; if (!iv && it.inShow) x++; if (iv && !it.inShow) plus++; }
      const p = verProj(v);
      const r = document.createElement('div'); r.className = 'verrow';
      r.innerHTML = `<div class="vt"><input type="text" maxlength="40"><small>w tej wersji: <b>${a}</b> · bez: ${x}${plus ? ` · dodane: ${plus}` : ''}${p ? ` · pokaz: „<span></span>”` : ''}</small></div>
        <div class="row" style="flex-wrap:wrap;gap:6px">
          <button class="btn small" data-v="see" type="button">Pokaż w siatce</button>
          <button class="btn small${p ? '' : ' primary'}" data-v="mk" type="button">${p ? '↻ Aktualizuj pokaz' : '▶ Utwórz pokaz'}</button>
          ${p ? '<button class="btn small" data-v="open" type="button">Otwórz pokaz</button>' : ''}
          ${NATIVE ? '<button class="btn small" data-v="copy" type="button">📁 Zapisz po kolei</button>' : ''}
          <button class="btn small ghost" data-v="del" type="button" title="Usuń wersję">🗑</button>
        </div>`;
      const inp = r.querySelector('input'); inp.value = v.name;
      inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); });
      inp.onchange = () => { const n = inp.value.trim(); if (n) { v.name = n; saveS(); refresh(); } };
      if (p) r.querySelector('.vt span').textContent = p.name;
      r.onclick = async e => {
        const a = e.target.closest('[data-v]'); if (!a) return;
        const k = a.dataset.v;
        if (k === 'see') { closeModal(); filter = 'vin:' + v.id; renderTimeline(); }
        else if (k === 'del') { if (!confirm(`Usunąć wersję „${v.name}”? Oznaczenia W znikną${p ? '; utworzony z niej pokaz zostaje na liście pokazów' : ''}.`)) return; S.vers = vers().filter(y => y !== v); for (const kk of Object.keys(O)) if (O[kk].vx) { delete O[kk].vx[v.id]; if (!Object.keys(O[kk].vx).length) delete O[kk].vx; cleanOv(kk); } saveO(); saveS(); if (filter.endsWith(':' + v.id)) filter = 'all'; refresh(); draw(); }
        else if (k === 'mk') {
          a.disabled = true; a.textContent = 'Zapisuję…';
          const res = await verMakeProject(v); if (!res) { draw(); return; }
          toast(res.isNew ? `Utworzono pokaz „${(verProj(v) || {}).name}” — znajdziesz go na liście pokazów.` : 'Zaktualizowano pokaz wersji: godziny, wybór zdjęć i poprawki z głównego.', 5000);
          draw();
        }
        else if (k === 'open') { if (confirm(`Otworzyć pokaz „${p.name}”? (Pokaz główny zostaje bez zmian, wrócisz do niego przez listę pokazów.)`)) { closeModal(); projSwitch(p.id); } }
        else if (k === 'copy') { closeModal(); openOrderCopy(); const s = $('#ocS'); if (s) { s.value = 'v:' + v.id; } }
      };
      L.append(r);
    }
    if (!vers().length) L.innerHTML = '<p class="hint" style="margin:0">Nie masz jeszcze wersji.</p>';
    const nw = b.querySelector('#vrNew'); nw.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') b.querySelector('#vrAdd').click(); });
    b.querySelector('#vrAdd').onclick = () => {
      const n = nw.value.trim(); if (!n) { nw.focus(); return; }
      S.vers = [...vers(), { id: 'v' + Date.now().toString(36), name: n }]; saveS(); refresh(); draw();
      toast(`Dodano „${n}”. W siatce: W — bez tego zdjęcia / z tym zdjęciem w tej wersji.`, 5000);
    };
  };
  draw();
}
(() => {
  const ref = $('#seriesBtn'); if (!ref) return;
  const b = document.createElement('button'); b.className = 'chip'; b.id = 'verBtn'; b.type = 'button'; b.textContent = '🏠 Wersje';
  b.title = 'Druga wersja pokazu z innym wyborem zdjęć (np. dla rodziny) — osobny pokaz i kopia plików po kolei';
  b.onclick = openVersions; ref.after(b);
})();
// pokaz utworzony z wersji — krótka informacja przy otwarciu
setTimeout(() => {
  const me = projList().find(p => p.id === PROJ);
  if (me && me.der) { const m = projList().find(p => p.id === me.der); if (m) toast(`To pokaz z wersji pokazu „${m.name}”. Godziny i wybór zdjęć najwygodniej zmieniać tam i kliknąć „🏠 Wersje → Aktualizuj pokaz”.`, 8000); }
}, 2500);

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
