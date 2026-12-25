
/* =========================================================
   1) Na miniaturach: skąd jest godzina (ręcznie / z pliku / dopasowana / przybliżona) — z wyłącznikiem
   2) Dopasowanie godzin serii po numerach plików (np. IMG_0001… od fotografa) między zdjęciami o znanej godzinie
   3) Kopie: porównanie obok siebie (K) i usuwanie z pokazu i z dysku do Kosza (Delete)
   ========================================================= */

/* ---------- 1. skąd godzina ---------- */
SRC_LABEL.series = 'Dopasowana w serii (po numerach plików)';
function tsrcOf(it) {
  const h = it.how;
  if (h === 'manual') return ['man', '✋ ręcznie', 'Godzina ustawiona ręcznie'];
  if (['exif', 'apple', 'udta', 'mvhd'].includes(h)) return ['file', '📷 z pliku', 'Godzina zapisana w pliku przez aparat / telefon'];
  if (h === 'name') return ['file', '📷 z nazwy', 'Godzina odczytana z nazwy pliku'];
  if (h === 'series') return ['ser', '🔢 seria', 'Dopasowana po numerach plików — między zdjęciami o znanej godzinie'];
  if (h === 'visual' || h === 'sequence') return ['auto', '≈ dopasowana', it.how === 'visual' ? 'Dopasowana do podobnego zdjęcia' : 'Dopasowana po numerze pliku'];
  if (h === 'live') return null;
  return ['apx', '? przybliżona', 'Godzina przybliżona — sprawdź'];
}
const markTile46 = markTile;
markTile = function (it) {
  markTile46(it);
  const t = tiles.get(it.key); if (!t) return;
  const cap = t.querySelector('.cap'); if (!cap) return;
  cap.querySelectorAll('.b.man, .b.match, .b.rev[title^="Godzina"]').forEach(x => x.remove());
  if (S.tileSrc === false) return;
  const s = tsrcOf(it); if (!s) return;
  const b = document.createElement('span'); b.className = 'b ts ' + s[0]; b.textContent = s[1]; b.title = s[2];
  const tm = cap.querySelector('.t'); if (tm) tm.after(b); else cap.prepend(b);
};
(() => {
  const row = $('#addFolder') && $('#addFolder').closest('.row'); if (!row) return;
  const l = document.createElement('label'); l.className = 'chk'; l.style.marginTop = '8px';
  l.innerHTML = '<input type="checkbox" id="sTileSrc"> <span>Na miniaturach: skąd godzina <small class="hint">(✋ ręcznie · 📷 z pliku · 🔢 seria · ≈ dopasowana · ? przybliżona)</small></span>';
  const b = document.createElement('div'); b.className = 'row'; b.style.marginTop = '8px';
  b.innerHTML = '<button class="btn small ghost" id="serBtn" type="button" title="Np. zdjęcia IMG od fotografa bez godziny — ułożą się po numerach między zdjęciami, których godzinę znamy">🔢 Dopasuj godziny po numerach</button>';
  row.after(l, b);
  const c = l.querySelector('input'); c.checked = S.tileSrc !== false;
  c.onchange = () => { S.tileSrc = c.checked; saveS(); for (const it of items) markTile(it); };
  b.querySelector('#serBtn').onclick = () => openSeriesFit();
})();

/* ---------- 2. seria po numerach ---------- */
function serKey(it) {
  const s = it.meta && it.meta.fname && it.meta.fname.seq;
  return s ? `${s.prefix}|${String(it.path || '').replace(/[^/\\]*$/, '')}|${it.source || ''}` : null;
}
const serN = it => it.meta.fname.seq.n;
const offOf = it => (+OFFS[it.device] || 0) * 60000;
function exifT(it) { const c = (it.cand || []).find(c => (c.src === 'exif' || c.src === 'apple') && c.conf >= 3); return c ? c.t + offOf(it) : null; }
function serGroups() {
  const g = new Map();
  for (const it of items) { if (!it.cand || it.live) continue; const k = serKey(it); if (!k) continue; if (!g.has(k)) g.set(k, []); g.get(k).push(it); }
  for (const L of g.values()) L.sort((a, b) => serN(a) - serN(b));
  return g;
}
// „zegar” serii: godzina z aparatu (choćby z przestawionym zegarem) albo data modyfikacji pliku, jeśli oddaje prawdziwe przerwy
function serClock(L) {
  const ex = L.filter(it => exifT(it) != null).length;
  if (ex >= L.length * 0.8) return { kind: 'exif', get: it => exifT(it) };
  const m = L.map(it => it.mtime || 0), d = [];
  let inc = 0; for (let i = 1; i < m.length; i++) { const x = m[i] - m[i - 1]; d.push(x); if (x >= 0) inc++; }
  const span = Math.max(...m) - Math.min(...m), pos = d.filter(x => x > 0);
  if (!d.length || inc / d.length < 0.9 || span < 10 * 60000 || pos.length < d.length * 0.5) return null;
  const mean = pos.reduce((s, x) => s + x, 0) / pos.length, sd = Math.sqrt(pos.reduce((s, x) => s + (x - mean) ** 2, 0) / pos.length);
  if (sd / mean < 1) return null;         // równe odstępy = czas eksportu/kopiowania, nie robienia zdjęć
  return { kind: 'mtime', get: it => it.mtime };
}
// godziny serii: punkty odniesienia (ręczne + podobne zdjęcia), między nimi prawdziwe przerwy (zegar pliku)
// albo przerwy wg podobieństwa kolejnych zdjęć (seria podobnych ujęć — gęsto, zmiana sceny — dłuższa przerwa)
function serSolve(L, cfg) {
  const A = [];
  for (const it of L) {
    const o = O[it.key] || {};
    if (o.t != null) A.push({ n: serN(it), t: o.t, w: 100, it });
    else if (cfg.vis && cfg.vis[it.key] != null) A.push({ n: serN(it), t: cfg.vis[it.key], w: 1, it });
  }
  A.sort((a, b) => a.n - b.n || a.t - b.t);
  const dp = A.map(a => a.w), pr = A.map(() => -1);
  for (let i = 0; i < A.length; i++) for (let j = 0; j < i; j++) if (A[j].t <= A[i].t && A[j].n <= A[i].n && dp[j] + A[i].w > dp[i]) { dp[i] = dp[j] + A[i].w; pr[i] = j; }
  let bi = -1; for (let i = 0; i < A.length; i++) if (bi < 0 || dp[i] > dp[bi]) bi = i;
  const K = []; for (let i = bi; i >= 0; i = pr[i]) K.unshift(A[i]);
  const out = new Map(), info = { anchors: K.length, man: K.filter(a => a.w === 100).length, vis: K.filter(a => a.w === 1).length, off: null, mode: '' };
  if (!K.length) return { out, info };
  // oś pomocnicza: zegar pliku albo skumulowane „przerwy” wg podobieństwa
  const clk = serClock(L), X = new Map();
  if (clk) { for (const it of L) X.set(it, clk.get(it)); info.mode = clk.kind; }
  else {
    let acc = 0; const W = cfg.w || {};
    const wv = Object.values(W).sort((a, b) => a - b), wd = wv.length ? wv[Math.floor(wv.length / 2)] : 1;
    L.forEach((it, i) => { if (i) acc += W[it.key] != null ? W[it.key] : wd; X.set(it, acc); });
    info.mode = cfg.w ? 'look' : 'num';
  }
  const ix = new Map(L.map((it, i) => [it, i]));
  // sekundy na jednostkę osi (dla zegara = 1, dla podobieństwa — z odcinków między punktami)
  let unit = 1;
  if (!clk) {
    const r = []; for (let i = 1; i < K.length; i++) { const dx = X.get(K[i].it) - X.get(K[i - 1].it); if (dx > 0) r.push((K[i].t - K[i - 1].t) / dx); }
    r.sort((a, b) => a - b); unit = r.length ? Math.max(4000, Math.min(180000, r[Math.floor(r.length / 2)])) : 20000;
  } else {
    const offs = K.map(a => a.t - X.get(a.it)).sort((a, b) => a - b); info.off = offs[Math.floor(offs.length / 2)];
  }
  for (const it of L) {
    if ((O[it.key] || {}).t != null) continue;
    if (cfg.vis && cfg.vis[it.key] != null && K.some(a => a.it === it)) { out.set(it, cfg.vis[it.key]); continue; }
    const x = X.get(it), i = ix.get(it);
    let lo = null, hi = null;
    for (const a of K) { if (ix.get(a.it) <= i) lo = a; else { hi = a; break; } }
    let t;
    if (lo && hi) {
      const x0 = X.get(lo.it), x1 = X.get(hi.it), sc = x1 > x0 ? (hi.t - lo.t) / (x1 - x0) : 0;
      if (x1 > x0 && (!clk || (sc > 0.8 && sc < 1.25))) t = lo.t + (x - x0) * sc;
      else if (clk) t = Math.min(hi.t, Math.max(lo.t, lo.t + (x - x0)));      // zegar nie pasuje do skali — samo przesunięcie
      else t = lo.t + (hi.t - lo.t) * (i - ix.get(lo.it)) / Math.max(1, ix.get(hi.it) - ix.get(lo.it));
    } else if (lo) t = lo.t + (x - X.get(lo.it)) * unit;
    else t = hi.t - (X.get(hi.it) - x) * unit;
    out.set(it, Math.round(t));
  }
  return { out, info };
}
const SER = { info: new Map() };
function serInject() {
  for (const it of items) if (it.cand) { const i = it.cand.findIndex(c => c.src === 'series'); if (i >= 0) it.cand.splice(i, 1); }
  const SR = S.series || {}; if (!Object.keys(SR).length) return;
  for (const [gk, L] of serGroups()) {
    const cfg = SR[gk]; if (!cfg || !cfg.on) continue;
    const { out, info } = serSolve(L, cfg); SER.info.set(gk, info);
    for (const [it, t] of out) it.cand.push({ src: 'series', t: t - offOf(it), conf: 9 });
  }
}
const computeTimeline46 = computeTimeline;
computeTimeline = function (...a) { try { serInject(); } catch (e) { console.warn(e); } return computeTimeline46.apply(this, a); };

async function serFindVis(gk, L, prog) {
  const ref = items.filter(it => !it.live && it.kind === 'image' && it.cand && serKey(it) !== gk && ['exif', 'apple', 'manual', 'name'].includes(it.how));
  const mine = L.filter(it => it.kind === 'image' && (O[it.key] || {}).t == null);
  const all = [...ref, ...mine]; let done = 0;
  let i = 0;
  await Promise.all([0, 1, 2].map(async () => { while (i < all.length) { const x = all[i++]; try { x._fp = await fpItem(x); } catch { x._fp = null; } prog(++done / all.length); } }));
  const vis = {}, w = {};
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], c = L[i];
    if (!c._fp) { try { c._fp = await fpItem(c); } catch { } }
    if (!a._fp) { try { a._fp = await fpItem(a); } catch { } }
    if (a._fp && c._fp && a.kind === 'image' && c.kind === 'image') { const sm = fpSim(a._fp, c._fp); w[c.key] = +(0.06 + Math.max(0, 1 - sm) * 3).toFixed(3); }
  }
  serFindVis.w = w;
  const byRef = new Map();
  for (const it of mine) {
    if (!it._fp) continue;
    let best = null, bs = -2, second = -2;
    for (const r of ref) {
      if (!r._fp) continue;
      const s = fpSim(it._fp, r._fp);
      if (s > bs) { if (best && Math.abs(best.t - r.t) > 120000) second = bs; bs = s; best = r; }
      else if (s > second && best && Math.abs(best.t - r.t) > 120000) second = s;
    }
    if (best && bs >= 0.93 && bs - second >= 0.02 && (!byRef.has(best.key) || byRef.get(best.key).s < bs)) byRef.set(best.key, { it, s: bs, t: best.t });
  }
  // jedno zdjęcie gościa = jeden punkt (z całej serii podobnych ujęć bierzemy najbardziej podobne)
  for (const x of byRef.values()) vis[x.it.key] = x.t;
  return vis;
}
function openSeriesFit(focusKey) {
  const b = openModal(); b.classList.add('wide');
  const exFr = L => L.filter(it => exifT(it) != null).length / L.length;
  const G = [...serGroups()].filter(([, L]) => L.length >= 3).sort((a, b2) => exFr(a[1]) - exFr(b2[1]) || b2[1].length - a[1].length);
  b.innerHTML = `<h3>🔢 Dopasuj godziny po numerach plików</h3>
    <p class="hint">Zdjęcia z jednego aparatu są ponumerowane po kolei (IMG_0001, IMG_0002…), więc ich kolejność jest pewna — brakuje tylko godzin. Program ułoży je w czasie między zdjęciami, których godzinę zna: <b>ustawionymi przez Ciebie ręcznie</b> i <b>bardzo podobnymi do zdjęć z pewną godziną</b> (np. ten sam moment z Twojego telefonu). Między tymi punktami <b>nie ustawia równo co sekundę</b>: bierze prawdziwe przerwy z godzin aparatu albo z daty zapisu plików (jeśli ją zachowały), a gdy ich nie ma — patrzy na zdjęcia: seria podobnych ujęć idzie gęsto, zmiana sceny to dłuższa przerwa.</p>
    <p class="hint">Najlepiej ustaw ręcznie godzinę 2–3 zdjęć z serii (początek, środek, koniec — w panelu po prawej albo przeciągając). Każda Twoja późniejsza poprawka przelicza resztę serii sama. Ręczne godziny zawsze mają pierwszeństwo.</p>
    <div class="verl" id="sfL"></div>
    <div class="row" style="justify-content:flex-end"><button class="btn small" data-close>Zamknij</button></div>`;
  const Lb = b.querySelector('#sfL');
  if (!G.length) Lb.innerHTML = '<p class="hint">Nie widzę ponumerowanych serii plików (np. IMG_1234, DSC_0001).</p>';
  const fmtOff = ms => { const m = Math.round(ms / 60000), a = Math.abs(m); return `${m < 0 ? '−' : '+'}${Math.floor(a / 60) ? Math.floor(a / 60) + ' h ' : ''}${a % 60} min`; };
  for (const [gk, L] of G) {
    const [pre, , src] = gk.split('|'), cfg = (S.series || {})[gk], info = SER.info.get(gk);
    const man = L.filter(it => (O[it.key] || {}).t != null).length, ex = L.filter(it => exifT(it) != null).length;
    const r = document.createElement('div'); r.className = 'verrow' + (focusKey && L.some(it => it.key === focusKey) ? ' focus' : '');
    r.innerHTML = `<div class="vt"><b class="sft"></b><small>${pl(L.length, 'plik', 'pliki', 'plików')} · nr ${serN(L[0])}–${serN(L[L.length - 1])} · z godziną w pliku: ${ex} · ustawione ręcznie: ${man}${ex === L.length && !(cfg && cfg.on) ? ' · <i>wszystkie mają godzinę z aparatu — zwykle nie trzeba</i>' : ''}${cfg && cfg.on && info ? ` · <b class="ok">dopasowana</b> (punkty: ręczne ${info.man}, podobne zdjęcia ${info.vis} · przerwy: ${info.mode === 'exif' ? 'z godzin aparatu' : info.mode === 'mtime' ? 'z daty zapisu plików' : info.mode === 'look' ? 'wg podobieństwa kolejnych zdjęć' : 'równe'})` : ''}</small><small class="sfmsg"></small></div>
      <div class="row" style="flex-wrap:wrap;gap:6px"><button class="btn small primary" data-s="go" type="button">${cfg && cfg.on ? '↻ Przelicz (poszukaj podobnych jeszcze raz)' : 'Dopasuj godziny'}</button>${cfg && cfg.on ? '<button class="btn small" data-s="see" type="button">Pokaż w siatce</button><button class="btn small ghost" data-s="off" type="button">Wyłącz dopasowanie</button>' : ''}</div>`;
    r.querySelector('.sft').textContent = `${pre}_… — folder „${src}”`;
    r.onclick = async e => {
      const a = e.target.closest('[data-s]'); if (!a) return;
      const msg = r.querySelector('.sfmsg');
      if (a.dataset.s === 'off') { S.series = { ...(S.series || {}) }; delete S.series[gk]; saveS(); refresh(); openSeriesFit(focusKey); return; }
      if (a.dataset.s === 'see') { closeModal(); filter = 'all'; query = pre.toLowerCase(); const si = $('#search'); if (si) si.value = query; renderTimeline(); return; }
      a.disabled = true;
      const vis = await serFindVis(gk, L, p => { msg.textContent = `Szukam podobnych zdjęć z pewną godziną… ${Math.round(p * 100)}%`; });
      S.series = { ...(S.series || {}), [gk]: { on: true, vis, w: serFindVis.w || {} } }; saveS(); refresh();
      const inf = SER.info.get(gk) || { anchors: 0 };
      if (!inf.anchors) toast(`Brak punktów odniesienia dla ${pre}_… — ustaw ręcznie godzinę choć jednego (najlepiej 2–3) zdjęć z tej serii; reszta ułoży się sama.`, 9000);
      else toast(`Ułożono serię ${pre}_… (${L.length}). Punkty: ręczne ${inf.man}, podobne zdjęcia ${inf.vis}. Przerwy między zdjęciami: ${inf.mode === 'exif' ? 'z godzin aparatu' : inf.mode === 'mtime' ? 'z daty zapisu plików' : 'wg podobieństwa kolejnych zdjęć (seria ujęć gęsto, zmiana sceny — dłuższa przerwa)'}. Każdą godzinę możesz poprawić.`, 9000);
      openSeriesFit(focusKey);
    };
    Lb.append(r);
  }
}

/* ---------- 3. kopie: porównanie i usuwanie ---------- */
function dupPartner(it) {
  if (it.dupOf && byKey.get(it.dupOf)) return byKey.get(it.dupOf);
  const c = items.find(x => x.dupOf === it.key); if (c) return c;
  if (it.match && byKey.get(it.match.key)) return byKey.get(it.match.key);
  return null;
}
async function similarNear(it) {
  if (!it.t) return null;
  const C = items.filter(x => x !== it && x.kind === it.kind && !x.live && Math.abs((x.t || 0) - it.t) < 20 * 60000);
  if (!C.length) return null;
  let f0; try { f0 = await fpItem(it); } catch { return null; }
  let best = null, bs = -2;
  for (const x of C) { let f; try { f = await fpItem(x); } catch { continue; } const s = fpSim(f0, f); if (s > bs) { bs = s; best = x; } }
  return bs >= 0.9 ? best : null;
}
// zachowaj miejsce w siatce: kafelek obok usuniętego / schowanego zostaje dokładnie tam, gdzie był ten plik
function keepPlace(key, fn) {
  const m = $('#main'), L = visTiles(), i = L.findIndex(t => t.dataset.key === key);
  const top0 = i >= 0 ? L[i].getBoundingClientRect().top : null;
  const near = i >= 0 ? [L[i], L[i + 1], L[i - 1]].filter(Boolean).map(t => t.dataset.key) : [];
  const st0 = m.scrollTop;
  fn();
  if (top0 == null) return;
  const a = near.map(k => tiles.get(k)).find(t => t && t.isConnected && t.getClientRects().length);
  if (a) m.scrollTop += a.getBoundingClientRect().top - top0; else m.scrollTop = st0;
}
function removeItem(it) {
  const L = visTiles(), i = L.findIndex(t => t.dataset.key === it.key);
  const nextKey = i >= 0 ? ((L[i + 1] || L[i - 1] || {}).dataset || {}).key : null;
  const wasOpen = Drawer.key === it.key;
  keepPlace(it.key, () => {
    const j = items.indexOf(it); if (j >= 0) items.splice(j, 1);
    byKey.delete(it.key);
    for (const x of items) if (x.dupOf === it.key) x.dupOf = null;
    delete O[it.key]; saveO(); try { idb.del('thumbs', it.key); idb.del('meta', it.key); } catch { }
    // panel zostaje otwarty (na następnym pliku) — inaczej siatka się poszerza i wszystko przeskakuje
    if (wasOpen) { if (nextKey && byKey.get(nextKey)) Drawer.key = nextKey; else Drawer.close(); }
    if (Review.on) { const k = Review.list.indexOf(it); if (k >= 0) { Review.list.splice(k, 1); if (!Review.list.length) { Review.close(); } else { Review.i = Math.min(Review.i, Review.list.length - 1); Review.render(); } } Review.dirty = true; }
    const t = tiles.get(it.key); if (t) { try { io.unobserve(t); } catch { } t.remove(); tiles.delete(it.key); }
    refresh();
    if (wasOpen && nextKey && byKey.get(nextKey)) Drawer.open(nextKey);
  });
  setTimeout(() => { const a = document.activeElement; if (a && a !== document.body && !a.isConnected) document.body.focus(); }, 0);
}
async function trashItem(it) {
  if (!NATIVE || !it.file || !it.file.native || !it.file.fullPath) { toast('Usuwanie z dysku działa w programie na komputerze. Schowałem plik z pokazu.'); hideItem(it); return false; }
  let r; try { r = await (await fetch(`/native/trash?t=${NATIVE.token}`, { method: 'POST', body: JSON.stringify({ path: it.file.fullPath }) })).json(); } catch (e) { r = { ok: false, err: e.message }; }
  if (!r.ok) { toast('Nie udało się usunąć: ' + (r.err || 'błąd') + ' — schowałem plik z pokazu.', 6000); hideItem(it); return false; }
  removeItem(it); toast(`🗑 „${it.name}” jest w Koszu (można go stamtąd przywrócić).`, 5000);
  return true;
}
function hideItem(it) { const o = ov(it.key); o.hidden = true; delete o.rej; saveO(); if (Review.on) { it.inShow = false; markTile(it); Review.badges(); Review.dirty = true; } else keepPlace(it.key, () => refresh()); }
const fmtDurL = d => { d = Math.round(d); const h = Math.floor(d / 3600), m = Math.floor(d / 60) % 60, x = d % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const DURC = new Map();
function durOf(x) {
  if (x.dur && isFinite(x.dur)) return Promise.resolve(x.dur);
  if (DURC.has(x.key)) return DURC.get(x.key);
  const p = new Promise(res => {
    if (!x.file) return res(null);
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true;
    const done = d => { clearTimeout(tm); v.removeAttribute('src'); try { v.load(); } catch { } if (d) x.dur = d; res(d); };
    const tm = setTimeout(() => done(null), 8000);
    v.onloadedmetadata = () => done(isFinite(v.duration) ? v.duration : null); v.onerror = () => done(null);
    v.src = fileURL(x.file);
  });
  DURC.set(x.key, p); return p;
}
const fmtMB = n => !n ? '' : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(n > 10485760 ? 0 : 1).replace('.', ',') + ' MB';
function openDupPanel(it, mode) {
  if (!it) return;
  const b = openModal(); b.classList.add('wide');
  b.innerHTML = `<div class="row" style="align-items:center"><h3 style="flex:1">${mode === 'del' ? '🗑 Usunąć?' : '⧉ Porównaj z kopią'}</h3><button class="btn small ghost" data-close>Zamknij (Esc)</button></div>
    <div class="dpw" id="dpW"></div><p class="hint" id="dpH"></p>`;
  const W = b.querySelector('#dpW'), H = b.querySelector('#dpH');
  const canTrash = !!(NATIVE && it.file && it.file.native);
  const col = (x, other) => {
    const c = document.createElement('div'); c.className = 'dpc';
    const px = x.dims ? x.dims.w * x.dims.h : 0, opx = other && other.dims ? other.dims.w * other.dims.h : 0;
    const better = other && (px > opx * 1.05 || (Math.abs(px - opx) <= opx * 0.05 && (x.size || 0) > (other.size || 0) * 1.1));
    const ts = tsrcOf(x);
    c.innerHTML = `<div class="dpimg"><img alt=""></div>
      <div class="dpn"><b></b>${better ? '<span class="b ts file">lepsza jakość</span>' : ''}</div>
      <small class="dpm"></small>${x.kind === 'video' ? '<div class="dpd"><b>⏱ …</b><span></span></div>' : ''}
      <div class="row" style="flex-wrap:wrap;gap:6px"><button class="btn small" data-d="hide" type="button">${x.inShow ? 'Schowaj z pokazu' : 'Poza pokazem ✓'}</button>${canTrash && x.file && x.file.native ? '<button class="btn small danger" data-d="trash" type="button">🗑 Usuń z pokazu i z dysku</button>' : ''}</div>`;
    c.querySelector('b').textContent = x.name;
    c.querySelector('.dpm').textContent = [x.source && ('folder: ' + x.source), x.dims && `${x.dims.w}×${x.dims.h}`, fmtMB(x.size), x.t && `${fmtFull(x.t)}${ts ? ' (' + ts[1].replace(/^\S+ /, '') + ')' : ''}`, x.inShow ? 'w pokazie' : 'poza pokazem'].filter(Boolean).join(' · ');
    c.querySelector('.dpm').title = x.path || '';
    const im = c.querySelector('img'); if (x.thumbURL) im.src = x.thumbURL;
    if (x.kind === 'video') {
      const pv = c.querySelector('.dpimg'); pv.classList.add('vid'); pv.title = 'Kliknij, żeby odtworzyć';
      pv.onclick = () => { if (pv.querySelector('video')) return; const v = document.createElement('video'); v.controls = true; v.autoplay = true; v.playsInline = true; v.src = fileURL(x.file); pv.replaceChildren(v); };
      durOf(x).then(d => {
        const el = c.querySelector('.dpd'); if (!el) return;
        el.querySelector('b').textContent = '⏱ ' + (d ? fmtDurL(d) : 'nie udało się odczytać');
        if (!other || other.kind !== 'video') return;
        durOf(other).then(od => {
          if (!d || !od) return;
          const df = d - od, sp = el.querySelector('span');
          if (Math.abs(df) <= 1) { sp.textContent = '= tyle samo co obok'; sp.className = 'ok'; }
          else { sp.textContent = `${df > 0 ? 'dłuższy' : 'krótszy'} o ${fmtDurL(Math.abs(df))}`; sp.className = 'warn'; }
        });
      });
    }
    if (x.kind === 'image') displayURL(x).then(u => { const n = new Image(); n.onload = () => { if (im.isConnected) im.src = u; }; n.src = u; }).catch(() => { });
    c.querySelector('[data-d=hide]').onclick = () => { if (x.inShow) { hideItem(x); closeModal(); toast(`Schowano z pokazu: ${x.name}`, 2500); } };
    const tb = c.querySelector('[data-d=trash]');
    if (tb) tb.onclick = async () => { tb.disabled = true; tb.textContent = 'Usuwam…'; const ok = await trashItem(x); if (ok) closeModal(); else tb.disabled = false; };
    return c;
  };
  const draw = other => {
    W.replaceChildren(col(it, other)); if (other) W.append(col(other, it));
    W.classList.toggle('one', !other);
    H.textContent = (other ? 'Porównaj i usuń gorszą kopię. ' : mode === 'cmp' ? 'Nie znalazłem kopii ani bardzo podobnego zdjęcia z tego samego czasu. ' : '')
      + (canTrash ? '„Usuń z pokazu i z dysku” przenosi plik do Kosza Windows (można go stamtąd przywrócić). ' : 'Usuwanie z dysku działa w programie na komputerze. ')
      + (mode === 'del' && canTrash ? 'Enter — usuń to (lewe) zdjęcie.' : '');
    const f = W.querySelector('.dpc [data-d=' + (mode === 'del' && canTrash ? 'trash' : 'hide') + ']'); if (f) setTimeout(() => f.focus(), 30);
  };
  const p = dupPartner(it);
  draw(p);
  if (!p) { H.textContent = 'Szukam podobnego zdjęcia z tego samego czasu…'; similarNear(it).then(x => { if (!$('#modal').hidden && b.isConnected && b.contains(W)) draw(x); }); }
}
// klawisze: siatka i Szybki przegląd
document.addEventListener('keydown', e => {
  if (Show.on || Review.on || e.ctrlKey || e.metaKey || e.altKey || !$('#modal').hidden) return;
  const f = e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]'); if (f && f.getClientRects().length && f.type !== 'range') return;
  if (!Drawer.key || $('#toolbar').hidden) return;
  if (e.key === 'Delete') { e.preventDefault(); openDupPanel(byKey.get(Drawer.key), 'del'); }
  else if (e.key.toLowerCase() === 'k') { e.preventDefault(); openDupPanel(byKey.get(Drawer.key), 'cmp'); }
});
window.addEventListener('keydown', e => {
  if (!Review.on || e.ctrlKey || e.metaKey || e.altKey || !$('#modal').hidden) return;
  if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
  if (e.key === 'Delete') { e.preventDefault(); e.stopImmediatePropagation(); openDupPanel(Review.cur(), 'del'); }
  else if (e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopImmediatePropagation(); openDupPanel(Review.cur(), 'cmp'); }
}, true);
(() => {
  const ref = $('#rvVer') || $('#rvHide'); if (!ref) return;
  const k = document.createElement('button'); k.className = 'btn small'; k.textContent = '⧉ Porównaj (K)'; k.onclick = () => openDupPanel(Review.cur(), 'cmp');
  const d = document.createElement('button'); d.className = 'btn small'; d.textContent = '🗑 Usuń (Del)'; d.onclick = () => openDupPanel(Review.cur(), 'del');
  ref.after(k, d);
})();
// panel po prawej: przyciski porównania / usuwania / serii
const drawerRender46 = Drawer.render.bind(Drawer);
Drawer.render = function () {
  drawerRender46();
  const it = byKey.get(this.key), d = $('#drawer'); if (!it || !d) return;
  const box = d.querySelector('.dmark .row'); if (!box) return;
  const p = dupPartner(it);
  const k = document.createElement('button'); k.className = 'btn small'; k.type = 'button'; k.textContent = p ? '⧉ Porównaj z kopią (K)' : '⧉ Porównaj (K)'; k.onclick = e => { e.stopPropagation(); openDupPanel(it, 'cmp'); };
  const x = document.createElement('button'); x.className = 'btn small'; x.type = 'button'; x.textContent = '🗑 Usuń… (Delete)'; x.onclick = e => { e.stopPropagation(); openDupPanel(it, 'del'); };
  box.append(k, x);
  const gk = serKey(it);
  if (gk) {
    const n = items.filter(y => serKey(y) === gk).length;
    if (n >= 3) { const s = document.createElement('button'); s.className = 'btn small ghost'; s.type = 'button'; const on = ((S.series || {})[gk] || {}).on; s.textContent = `🔢 ${on ? 'Seria dopasowana' : 'Dopasuj godziny serii'} ${it.meta.fname.seq.prefix}_… (${n})`; s.onclick = e => { e.stopPropagation(); openSeriesFit(it.key); }; box.append(s); }
  }
  if (it.how === 'series') { const w = d.querySelector('.why'); if (w && !w.textContent) w.textContent = 'Godzina dopasowana w serii: plik stoi po numerze między zdjęciami o znanej godzinie. Jeśli się nie zgadza — popraw ją, a reszta serii przeliczy się sama.'; }
};
