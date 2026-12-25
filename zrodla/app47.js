
/* =========================================================
   Szybkie porządkowanie godzin:
   - edycja godziny: domyślnie dzień pokazu, podpowiedź z sąsiedniego numeru pliku (IMG_16 → IMG_17 kilka sekund później),
     Enter = zapisz i następne zdjęcie
   - siatka wg nazwy pliku (np. w „Do sprawdzenia”)
   - zaznaczanie kilku zdjęć (Ctrl / Shift + klik, Shift + strzałki, Ctrl+A) i ustawienie godzin co N sekund
   ========================================================= */
const UNSURE = new Set(['approx', 'unplaced', 'wa', 'mtime', 'nameDay']);
const isUnsure = it => it.review || UNSURE.has(it.how);
const isSure = it => !it.review && !UNSURE.has(it.how) && it.how !== 'live';
const showDay = () => (win && win.startKey) || S.startDay || '';
const nameCmp = (a, b) => a.name.localeCompare(b.name, 'pl', { numeric: true, sensitivity: 'base' });
function parseDT(d, t) {
  if (!d || !t) return null;
  const [y, m, day] = d.split('-').map(Number), [h, mi, s = 0] = t.split(':').map(Number);
  const v = new Date(y, m - 1, day, h, mi, s).getTime();
  return isFinite(v) && y > 1990 && y < 2100 ? v : null;
}
// podpowiedź: sąsiedni numer z tego samego aparatu (i folderu), którego godzina jest pewna
function neighborSuggest(it) {
  const gk = serKey(it); if (!gk) return null;
  const n = serN(it); let lo = null, hi = null;
  for (const x of items) {
    if (x === it || !x.cand || serKey(x) !== gk || !isSure(x)) continue;
    const m = serN(x);
    if (m < n && (!lo || m > serN(lo))) lo = x;
    if (m > n && (!hi || m < serN(hi))) hi = x;
  }
  const dl = lo ? n - serN(lo) : 1e9, dh = hi ? serN(hi) - n : 1e9;
  if (lo && dl <= 60) {
    let t = lo.t + Math.min(60, 3 * dl) * 1000;
    if (hi && dh <= 60 && hi.t > lo.t && t >= hi.t) t = lo.t + (hi.t - lo.t) * dl / (dl + dh);
    return { t: Math.round(t), ref: lo, after: true };
  }
  if (hi && dh <= 60) return { t: hi.t - Math.min(60, 3 * dh) * 1000, ref: hi, after: false };
  return null;
}

/* ---------- edycja godziny w panelu ---------- */
function drawerNext(fromKey) {
  const L = visTiles(), i = L.findIndex(t => t.dataset.key === fromKey);
  return i >= 0 ? (L[i + 1] || null) : null;
}
const drawerRender47 = Drawer.render.bind(Drawer);
Drawer.render = function () {
  drawerRender47();
  const it = byKey.get(this.key), d = $('#drawer'); if (!it || !d) return;
  const ti0 = d.querySelector('[data-a=time]'), td0 = d.querySelector('[data-a=tdate]'), ts0 = d.querySelector('[data-a=timesave]');
  if (!ti0 || !td0 || !ts0) return;
  // nowe pola (bez starych zdarzeń) — pełna kontrola nad Enterem i zapisem
  const ti = ti0.cloneNode(true), td = td0.cloneNode(true), tsv = ts0.cloneNode(true);
  ti0.replaceWith(ti); td0.replaceWith(td); ts0.replaceWith(tsv);
  const cur = toLocalInput(it.t), curD = cur.slice(0, 10), curT = cur.slice(11, 19);
  const sg = isUnsure(it) || it.how === 'visual' || it.how === 'sequence' ? neighborSuggest(it) : null;
  const inWin = win ? it.t >= win.start && it.t < win.end : true;
  let tipTxt = '';
  if (sg && isUnsure(it)) {
    const s = toLocalInput(sg.t); td.value = s.slice(0, 10); ti.value = s.slice(11, 19);
    tipTxt = `Podpowiedź: ${fmtHMS(sg.t)} — ${sg.after ? 'kilka sekund po' : 'kilka sekund przed'} ${sg.ref.name} (${fmtHMS(sg.ref.t)}). Enter zapisuje.`;
  } else if (!inWin && showDay()) td.value = showDay();
  const changed = () => td.value !== curD || ti.value !== curT;
  tsv.hidden = !changed();
  let dirty = false;
  const commit = (next) => {
    const t = parseDT(td.value, ti.value);
    if (t == null) { toast('Sprawdź dzień i godzinę.'); return; }
    const nx = next ? drawerNext(it.key) : null, nxKey = nx && nx.dataset.key;
    if (t !== it.t || (O[it.key] || {}).t == null) { ov(it.key).t = t; saveO(); }
    dirty = false;
    refresh();
    toast(`Zapisano ${fmtHMS(t)}${next && nxKey ? ' → następne' : ''}`, 1100);
    if (next && nxKey && byKey.get(nxKey)) {
      const tile = tiles.get(nxKey);
      if (tile && tile.isConnected) selTile(tile); else Drawer.open(nxKey);
      setTimeout(() => { const f = $('#drawer [data-a=time]'); if (f) f.focus(); }, 30);
    }
  };
  for (const el of [ti, td]) {
    el.addEventListener('input', () => { dirty = true; tsv.hidden = !changed(); });
    el.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === 'NumpadEnter') { e.preventDefault(); commit(true); }
      else if (e.key === 'Escape') { e.preventDefault(); el.blur(); }
    });
    el.addEventListener('blur', () => setTimeout(() => { if (dirty && document.activeElement !== ti && document.activeElement !== td && byKey.get(it.key) && Drawer.key === it.key) commit(false); }, 200));
  }
  tsv.onclick = e => { e.stopPropagation(); commit(false); };
  // podpowiedź i skrót
  const lab = ti.closest('label') || ti.closest('.field');
  if (lab) {
    const h = document.createElement('div'); h.className = 'tsug';
    if (tipTxt) h.innerHTML = `<b>💡</b> <span></span>`;
    else if (sg) { h.innerHTML = '<b>💡</b> <span></span> <button class="linkbtn" type="button">Użyj</button>'; }
    if (h.innerHTML) {
      h.querySelector('span').textContent = tipTxt || `Sąsiedni numer: ${sg.ref.name} o ${fmtHMS(sg.ref.t)} → proponuję ${fmtHMS(sg.t)}.`;
      const ub = h.querySelector('button'); if (ub) ub.onclick = e => { e.preventDefault(); e.stopPropagation(); const s = toLocalInput(sg.t); td.value = s.slice(0, 10); ti.value = s.slice(11, 19); dirty = true; tsv.hidden = false; ti.focus(); };
      lab.after(h);
    }
    const sm = lab.querySelector('small.hint'); if (sm) sm.textContent = 'Wpisz godzinę i naciśnij Enter — zapisze i przejdzie do następnego zdjęcia. „Zapisz” — bez przechodzenia. Kilka zdjęć naraz: Ctrl + klik.';
  }
};

/* ---------- siatka wg nazwy pliku ---------- */
const NS = { on: LS.get('gridByName', false) };
const renderTimeline47 = renderTimeline;
renderTimeline = function (...a) {
  if (!NS.on) return renderTimeline47.apply(this, a);
  const has = items.length > 0;
  $('#empty').hidden = has; $('#toolbar').hidden = !has;
  if (!has) { $('#notice').hidden = true; return; }
  renderChips();
  const root = $('#timeline'), frag = document.createDocumentFragment();
  const L = order.filter(passes).sort(nameCmp);
  const h = document.createElement('div'); h.className = 'dayhead';
  h.innerHTML = '<h2>Wg nazwy pliku</h2><span class="d">godzina i część dnia widoczne na miniaturach · kliknij „Kolejność”, żeby wrócić do osi czasu</span><span class="c"></span>';
  h.querySelector('.c').textContent = pl(L.length, 'plik', 'pliki', 'plików');
  const g = document.createElement('div'); g.className = 'grid';
  for (const it of L) { const t = tileFor(it); markTile(it); g.append(t); }
  frag.append(h, g);
  root.replaceChildren(frag);
  if (!L.length) root.innerHTML = '<p class="hint" style="margin:30px 0">Nic nie pasuje do tego filtra.</p>';
  try { updSrcFilter(); } catch { }
  updSortBtn();
};
function updSortBtn() { const b = $('#sortBtn'); if (b) { b.textContent = NS.on ? '🔤 Kolejność: wg nazwy' : '🕒 Kolejność: wg godziny'; b.setAttribute('aria-pressed', NS.on); } }
(() => {
  const ref = $('#reviewBtn'); if (!ref) return;
  const b = document.createElement('button'); b.className = 'chip'; b.id = 'sortBtn'; b.type = 'button';
  b.title = 'Ułóż siatkę po nazwach plików (IMG_4, IMG_16, IMG_17…) — łatwiej ustawić godziny zdjęć bez daty. Szybki przegląd też idzie wtedy po nazwach.';
  b.onclick = () => { NS.on = !NS.on; LS.set('gridByName', NS.on); renderTimeline(); updSortBtn(); if (Drawer.key) { const t = tiles.get(Drawer.key); if (t) t.scrollIntoView({ block: 'center' }); } };
  ref.before(b); updSortBtn();
})();
const reviewOpen47 = Review.open.bind(Review);
Review.open = function (key) {
  reviewOpen47(key);
  if (NS.on && this.on && this.list.length) { const c = this.list[this.i]; this.list.sort(nameCmp); this.i = Math.max(0, this.list.indexOf(c)); this.render(); }
};

/* ---------- zaznaczanie kilku zdjęć i godziny co N sekund ---------- */
const SEL = { keys: new Set(), anchor: null };
const markTile47 = markTile;
markTile = function (it) { markTile47(it); const t = tiles.get(it.key); if (t) t.classList.toggle('msel', SEL.keys.has(it.key)); };
function selRefresh(keys) { for (const k of keys) { const it = byKey.get(k); if (it) markTile(it); } updSelBar(); }
function selClear() { const k = [...SEL.keys]; SEL.keys.clear(); SEL.anchor = null; selRefresh(k); }
function selToggle(k, on) { if (on === undefined) on = !SEL.keys.has(k); if (on) SEL.keys.add(k); else SEL.keys.delete(k); selRefresh([k]); }
function selRange(a, b) {
  const L = visTiles().map(t => t.dataset.key), i = L.indexOf(a), j = L.indexOf(b); if (i < 0 || j < 0) { selToggle(b, true); return; }
  const ch = []; for (let x = Math.min(i, j); x <= Math.max(i, j); x++) { SEL.keys.add(L[x]); ch.push(L[x]); }
  selRefresh(ch);
}
$('#timeline').addEventListener('click', e => {
  const t = e.target.closest('.tile'); if (!t) return;
  const k = t.dataset.key;
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (!SEL.keys.size && Drawer.key && Drawer.key !== k) selToggle(Drawer.key, true);
    selToggle(k); SEL.anchor = k; return;
  }
  if (e.shiftKey) {
    e.preventDefault(); e.stopImmediatePropagation();
    selRange(SEL.anchor || Drawer.key || k, k); SEL.anchor = SEL.anchor || Drawer.key || k; return;
  }
  if (SEL.keys.size) selClear();
}, true);
document.addEventListener('keydown', e => {
  if (Show.on || Review.on || !$('#modal').hidden || $('#toolbar').hidden || document.body.classList.contains('console-on')) return;
  const f = e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
  if (f && f.getClientRects().length && f.type !== 'range') return;
  const k = e.key;
  if (e.shiftKey && /^Arrow/.test(k)) {
    e.preventDefault(); e.stopImmediatePropagation();
    const a = Drawer.key; if (a) { SEL.keys.add(a); if (!SEL.anchor) SEL.anchor = a; }
    gridMove(k); if (Drawer.key) SEL.keys.add(Drawer.key); selRefresh([a, Drawer.key].filter(Boolean));
    return;
  }
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'a') {
    e.preventDefault(); e.stopImmediatePropagation();
    const L = visTiles().map(t => t.dataset.key); for (const x of L) SEL.keys.add(x); selRefresh(L); return;
  }
  if (!SEL.keys.size) return;
  if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); selClear(); return; }
  if (k.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); selHide(); return; }
  if (k === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); const b = $('#selGo'); if (b) b.click(); }
}, true);
function selItems(how) {
  const L = [...SEL.keys].map(k => byKey.get(k)).filter(Boolean);
  if (how === 'name') return L.sort(nameCmp);
  if (how === 'time') return L.sort((a, b) => a.t - b.t || nameCmp(a, b));
  const pos = new Map(visTiles().map((t, i) => [t.dataset.key, i]));
  return L.sort((a, b) => (pos.get(a.key) ?? 1e9) - (pos.get(b.key) ?? 1e9));
}
function selHide() {
  const L = selItems(); if (!L.length) return;
  const allOff = L.every(it => !it.inShow);
  for (const it of L) { const o = ov(it.key); o.hidden = allOff ? false : true; if (o.hidden) delete o.rej; }
  saveO(); selClear(); refresh(); toast(allOff ? `Przywrócono do pokazu: ${L.length}` : `Schowano z pokazu: ${L.length} (Ctrl+Z — cofnij)`, 2500);
}
function updSelBar() {
  let bar = $('#selBar');
  if (!SEL.keys.size) { if (bar) bar.hidden = true; return; }
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'selBar';
    bar.innerHTML = `<b id="selN"></b>
      <label>dzień <input type="date" id="selD"></label>
      <label>od godziny <input type="time" step="1" id="selT"></label>
      <label>co <input type="number" id="selS" min="0" max="600" value="1" style="width:56px"> s</label>
      <label>kolejność <select id="selO"><option value="grid">jak w siatce</option><option value="name">wg nazwy pliku</option><option value="time">wg obecnej godziny</option></select></label>
      <button class="btn small primary" id="selGo" type="button">Ustaw godziny (Enter)</button>
      <button class="btn small" id="selH" type="button">Schowaj / przywróć (H)</button>
      <button class="btn small ghost" id="selX" type="button">✕ Odznacz (Esc)</button>`;
    $('#timeline').after(bar);
    for (const el of bar.querySelectorAll('input, select')) el.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'NumpadEnter') { e.preventDefault(); $('#selGo').click(); } if (e.key === 'Escape') { e.preventDefault(); selClear(); } });
    bar.querySelector('#selO').value = NS.on ? 'name' : 'grid';
    bar.querySelector('#selGo').onclick = () => {
      const t0 = parseDT($('#selD').value, $('#selT').value), st = Math.max(0, +$('#selS').value || 0);
      if (t0 == null) { toast('Wpisz dzień i godzinę.'); $('#selT').focus(); return; }
      const L = selItems($('#selO').value);
      L.forEach((it, i) => { ov(it.key).t = t0 + i * st * 1000; });
      saveO(); const n = L.length; selClear(); refresh();
      toast(`Ustawiono ${pl(n, 'plik', 'pliki', 'plików')}: od ${fmtHMS(t0)}${st ? ` co ${st} s` : ''}. Ctrl+Z — cofnij.`, 4000);
    };
    bar.querySelector('#selH').onclick = selHide;
    bar.querySelector('#selX').onclick = selClear;
  }
  bar.hidden = false;
  $('#selN').textContent = `Zaznaczone: ${SEL.keys.size}`;
  const d = $('#selD'), t = $('#selT');
  if (!d.value || bar._n === 0) {
    const first = selItems()[0], sg = first && neighborSuggest(first);
    const base = sg ? sg.t : first && (!win || (first.t >= win.start && first.t < win.end)) ? first.t : null;
    d.value = base ? toLocalInput(base).slice(0, 10) : showDay();
    if (!t.value) t.value = base ? toLocalInput(base).slice(11, 19) : '';
  }
  bar._n = SEL.keys.size;
}
// po wyczyszczeniu zaznaczenia pola paska zaczynają od nowa
const selClear47 = selClear;
selClear = function () { selClear47(); const b = $('#selBar'); if (b) { b._n = 0; const d = $('#selD'), t = $('#selT'); if (d) d.value = ''; if (t) t.value = ''; } };

/* filtr „🔢 W serii” — zdjęcia ułożone po numerach (wychodzą z „Do sprawdzenia”, a tu łatwo je przejrzeć) */
const passes47 = passes;
passes = function (it) { if (!passes47(it)) return false; return filter === 'ser' ? it.how === 'series' : true; };
const renderChips47 = renderChips;
renderChips = function () {
  renderChips47();
  const n = order.filter(it => it.how === 'series' && (!FF.f || it.source === FF.f)).length;
  if (!n && filter !== 'ser') return;
  const b = document.createElement('button'); b.className = 'chip'; b.setAttribute('aria-pressed', filter === 'ser');
  b.innerHTML = `🔢 Ułożone w serii<span class="n">${n}</span>`; b.title = 'Zdjęcia, którym program dopasował godzinę po numerach — przejrzyj i popraw, jeśli trzeba';
  b.onclick = () => { filter = 'ser'; renderTimeline(); };
  const ref = [...$$('#chips .chip')].find(c => /Do sprawdzenia/.test(c.textContent));
  if (ref) ref.after(b); else $('#chips').append(b);
};

/* „Godzina z daty zrobienia” dla wszystkich plików z jednego źródła (np. iPhone) */
const TAKEN = ['exif', 'apple', 'udta', 'mvhd'];
function takenCand(it) { let b = null; for (const c of it.cand || []) if (TAKEN.includes(c.src) && (!b || c.conf > b.conf)) b = c; return b; }
function openTakenForSource(dev) {
  const L = items.filter(it => it.device === dev && !it.live), W = L.filter(takenCand), no = L.length - W.length;
  const man = W.filter(it => (O[it.key] || {}).t != null).length;
  const other = W.filter(it => (O[it.key] || {}).t == null && !TAKEN.includes(it.how)).length;
  const off = +OFFS[dev] || 0;
  const b = openModal();
  b.innerHTML = `<h3>📷 Godzina z daty zrobienia</h3>
    <p>Źródło: <b id="tkD"></b> · ${pl(L.length, 'plik', 'pliki', 'plików')}</p>
    <p class="hint">Wszystkie pliki z tego źródła, które mają zapisaną datę zrobienia (<b>${W.length}</b>), dostaną godzinę dokładnie z niej — także te, które program wcześniej dopasował inaczej (${other}).${no ? ` <b>${no}</b> nie ma daty zrobienia (np. przesłane Messengerem albo WhatsAppem) — zostają bez zmian.` : ''}</p>
    ${man ? `<label class="chk"><input type="checkbox" id="tkMan" checked> <span>Zastąp też godziny ustawione ręcznie (${man})</span></label>` : ''}
    ${off ? `<label class="chk"><input type="checkbox" id="tkOff"> <span>Wyzeruj przesunięcie zegara tego źródła (teraz ${off > 0 ? '+' : ''}${off} min) — zaznacz, jeśli zegar telefonu był dobry</span></label>` : ''}
    <p class="hint">Ctrl+Z cofa zmianę godzin.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn small ghost" data-close>Anuluj</button><button class="btn small primary" id="tkGo" type="button"${W.length ? '' : ' disabled'}>Ustaw z daty zrobienia (${W.length})</button></div>`;
  b.querySelector('#tkD').textContent = srcLabel(dev);
  b.querySelector('#tkGo').onclick = () => {
    const repl = !!(b.querySelector('#tkMan') || {}).checked;
    let n = 0;
    for (const it of W) {
      const o = ov(it.key);
      if (o.t != null && !repl) continue;
      delete o.t; o.dateSrc = takenCand(it).src; cleanOv(it.key); n++;
    }
    if ((b.querySelector('#tkOff') || {}).checked) { delete OFFS[dev]; LS.set('offsets', OFFS); }
    saveO(); closeModal(); refresh();
    toast(`${srcLabel(dev)}: ${pl(n, 'plik ma', 'pliki mają', 'plików ma')} godzinę z daty zrobienia.${no ? ` Bez daty: ${no}.` : ''}`, 5000);
  };
}
const updSrcFilter47 = updSrcFilter;
updSrcFilter = function () {
  updSrcFilter47();
  const bar = $('#srcBar'); if (!bar || bar.hidden || !SRCF.f || bar.querySelector('[data-tk]')) return;
  const n = items.filter(it => it.device === SRCF.f && takenCand(it)).length; if (!n) return;
  const x = document.createElement('button'); x.className = 'btn small'; x.dataset.tk = '1'; x.type = 'button';
  x.textContent = `📷 Godzina z daty zrobienia (${n})`; x.title = 'Ustaw wszystkim plikom z tego źródła godzinę z zapisanej daty zrobienia';
  x.onclick = () => openTakenForSource(SRCF.f);
  const c = bar.querySelector('[data-close]'); if (c) c.before(x); else bar.append(x);
};

/* na miniaturach: data zrobienia zapisana w pliku — dla zdjęć, których godzina w pokazie pochodzi skądinąd (np. ustawiona ręcznie) */
const markTile47b = markTile;
markTile = function (it) {
  markTile47b(it);
  if (S.tileSrc === false || it.live || TAKEN.includes(it.how)) return;
  const t = tiles.get(it.key), cap = t && t.querySelector('.cap'); if (!cap) return;
  const c = takenCand(it), b = document.createElement('span');
  if (c) {
    const ft = c.t + offOf(it), diff = Math.round((it.t - ft) / 60000), sameDay = ymd(new Date(ft)) === ymd(new Date(it.t));
    b.className = 'b tk' + (Math.abs(diff) > 2 ? ' warn' : ' okk');
    b.textContent = `📷 ${sameDay ? '' : fmtFull(ft).slice(0, 5) + ' '}${fmtHMS(ft)}`;
    b.title = `Data zrobienia zapisana w pliku: ${fmtFull(c.t)}${offOf(it) ? ` (z przesunięciem zegara źródła: ${fmtFull(ft)})` : ''}\n` +
      (Math.abs(diff) > 2 ? `W pokazie stoi o ${Math.abs(diff) >= 60 ? Math.floor(Math.abs(diff) / 60) + ' h ' : ''}${Math.abs(diff) % 60} min ${diff > 0 ? 'później' : 'wcześniej'}.` : 'Zgadza się z godziną w pokazie (± 2 min).');
  } else { b.className = 'b tk none'; b.textContent = '⌀ bez daty w pliku'; b.title = 'Plik nie ma zapisanej daty zrobienia (np. przesłany Messengerem / WhatsAppem albo zapisany z internetu)'; }
  const ts = cap.querySelector('.b.ts'); if (ts) ts.after(b); else { const tm = cap.querySelector('.t'); if (tm) tm.after(b); else cap.prepend(b); }
};

/* H / X / W na kafelku: siatka nie przeskakuje */
const gridAct47 = gridAct;
gridAct = function (k, it) { const key = (it || byKey.get(Drawer.key) || {}).key; if (!key) return gridAct47(k, it); keepPlace(key, () => gridAct47(k, it)); };

/* projekt z laptopa (pendrive / iPad): godziny dokładnie jak na laptopie — dopóki ich tu nie zmienisz ręcznie */
SRC_LABEL.baked = 'Godzina z laptopa';
const BAKED = LS.get('baked', null);
const computeTimeline47 = computeTimeline;
computeTimeline = function (...a) {
  if (!BAKED) return computeTimeline47.apply(this, a);
  for (const it of items) {
    if (!it.cand) continue;
    const i = it.cand.findIndex(c => c.src === 'baked'); if (i >= 0) it.cand.splice(i, 1);
    const b = BAKED[it.key], o = O[it.key] || {};
    if (b && o.t == null && !o.dateSrc) it.cand.push({ src: 'baked', t: b[0] - offOf(it), conf: 10 });
  }
  const r = computeTimeline47.apply(this, a);
  let fix = false;
  for (const it of items) if (it.how === 'baked') { const b = BAKED[it.key]; it.how = b[1]; it.review = !!b[2]; fix = true; }
  return r;
};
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
