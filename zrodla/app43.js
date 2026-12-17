
/* =========================================================
   Podpis źródła: przy zdjęciach z wybranego folderu dyskretny napis w rogu,
   np. „Archiwum własne”, „Materiały własne”, „Zdjęcia: Kasia” — gdy w pokazie są też zdjęcia od fotografa.
   ========================================================= */
const SRCTAG_POS = { bl: 'na dole po lewej', br: 'na dole po prawej', tl: 'u góry po lewej', tr: 'u góry po prawej' };
function srcTagOn() { return S.srcTagOn !== false; }
function srcTagOf(it) { if (!it || !srcTagOn()) return ''; const t = (S.srcTags || {})[it.source]; return t ? String(t).trim() : ''; }
function srcTagEl() {
  let e = $('#srcTag');
  if (!e || !e.isConnected) { e = document.createElement('div'); e.id = 'srcTag'; e.className = 'srctag'; e.hidden = true; $('#show').append(e); }
  return e;
}
function srcTagShow(s) {
  const e = srcTagEl(), it = s && s.items && s.items[0], t = it ? srcTagOf(it) : '';
  e.textContent = t; e.hidden = !t; e.dataset.pos = S.srcTagPos || 'br';
  // na dole po lewej — nad podpisem z godziną / miejscem
  if (t && (S.srcTagPos || 'br') === 'bl') { const c = $('#caption'); const h = c && c.textContent ? c.getBoundingClientRect().height : 0; e.style.bottom = h ? `calc(3.2vh + ${Math.round(h + 8)}px)` : ''; }
  else e.style.bottom = '';
}
const setCaptionST = setCaption;
setCaption = function (s) { const r = setCaptionST(s); try { srcTagShow(s); } catch { } return r; };
// lista folderów (źródeł) w ustawieniach
function srcTagSources() { const m = new Map(); for (const it of items) if (it.source) m.set(it.source, (m.get(it.source) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); }
let SRCTSIG = '';
function renderSrcTags(force) {
  const box = $('#srcTagList'); if (!box) return;
  const list = srcTagSources(), sig = list.map(x => x.join(':')).join('|') + JSON.stringify(S.srcTags || {}) + srcTagOn();
  if (!force && sig === SRCTSIG) return; SRCTSIG = sig;
  box.replaceChildren();
  if (!list.length) { box.innerHTML = '<p class="hint">Najpierw dodaj foldery ze zdjęciami.</p>'; return; }
  for (const [src, n] of list) {
    const r = document.createElement('div'); r.className = 'strow';
    r.innerHTML = '<div class="stn"><b></b><small></small></div><input type="text" maxlength="60" list="srcTagSugg" placeholder="bez podpisu">';
    r.querySelector('b').textContent = '📁 ' + src; r.querySelector('small').textContent = pl(n, 'plik', 'pliki', 'plików');
    const inp = r.querySelector('input'); inp.value = (S.srcTags || {})[src] || '';
    inp.addEventListener('keydown', e => e.stopPropagation());
    inp.onchange = () => { S.srcTags = { ...(S.srcTags || {}) }; const v = inp.value.trim(); if (v) S.srcTags[src] = v; else delete S.srcTags[src]; saveS(); if (Show.on) srcTagShow(slides[Show.idx]); Remote.push(); };
    box.append(r);
  }
}
heartbeat(() => { if (!Show.on) renderSrcTags(); });
(() => {
  const on = $('#sSrcTag'), pos = $('#sSrcTagPos');
  if (on) { on.checked = srcTagOn(); on.onchange = () => { S.srcTagOn = on.checked; saveS(); if (Show.on) srcTagShow(slides[Show.idx]); Remote.push(); }; }
  if (pos) { pos.value = S.srcTagPos || 'br'; pos.onchange = () => { S.srcTagPos = pos.value; saveS(); if (Show.on) srcTagShow(slides[Show.idx]); Remote.push(); }; }
})();
// szybkie ustawienia (pilot, ⚙)
QS_KEYS.splice(QS_KEYS.findIndex(x => x[0] === 'captions') + 1, 0, ['srcTag', 'Podpis źródła (np. „Archiwum własne”)']);
const qsGetST = qsGet;
qsGet = function (k) { return k === 'srcTag' ? srcTagOn() : qsGetST(k); };
const qsSetST = qsSet;
qsSet = function (k, v) {
  if (k === 'srcTag') { S.srcTagOn = !!v; saveS(); const c = $('#sSrcTag'); if (c) c.checked = !!v; if (Show.on) srcTagShow(slides[Show.idx]); Remote.push(); return; }
  return qsSetST(k, v);
};

/* =========================================================
   Drugi pokój: telewizor ze Stickiem (Fire TV, Android TV), Smart TV albo drugi laptop otwiera adres w przeglądarce
   i pokazuje TO SAMO co główny telewizor (HDMI z laptopa): zdjęcia, filmy z dźwiękiem, muzykę, przerwy, ogłoszenia,
   życzenia, napisy, ramki — a sterujesz jak zawsze (laptop, telefon-pilot, pilot Bluetooth).
   ========================================================= */
const ROOM2 = { list: [], t: 0, sig: '', msig: '' };
const room2On = () => NATIVE && Show.on && !document.body.classList.contains('castmode') && ROOM2.list.length > 0;
heartbeat(async () => {
  if (!NATIVE || !Show.on || document.body.classList.contains('castmode') || Date.now() - ROOM2.t < 1500) return;
  ROOM2.t = Date.now();
  const was = ROOM2.list.length;
  try { ROOM2.list = ((await (await fetch(`/native/tvclients?t=${NATIVE.token}`)).json()).list) || []; } catch { ROOM2.list = []; }
  CASTC.list = ROOM2.list;
  if (ROOM2.list.length !== was) flash(ROOM2.list.length > was ? `📺 Drugi pokój połączony (${ROOM2.list.map(d => d.name).join(', ')})` : '📺 Drugi pokój rozłączony');
  // muzyka z plików / radio: udostępnienie urządzeniom w drugim pokoju
  if (room2On()) {
    let path = '', radio = '';
    if (S.musicSource === 'files') { const f = Music.files[Music.order ? Music.order[Music.idx] : 0]; path = f && f.native ? f.fullPath : ''; }
    if (S.musicSource === 'radio') radio = S.radioUrl || '';
    const sig = path + '|' + radio;
    if (sig !== ROOM2.msig) { ROOM2.msig = sig; try { await fetch(`/native/castmusic?t=${NATIVE.token}`, { method: 'POST', body: JSON.stringify({ path, radio }) }); } catch { ROOM2.msig = ''; } }
  }
});
// muzyka: urządzenie w drugim pokoju gra ten sam utwór w tym samym miejscu (laptop gra dalej u siebie)
const castMusRawR2 = castMusRaw;
castMusRaw = function () {
  if (document.body.classList.contains('castmode')) return castMusRawR2();
  if (!room2On()) return null;
  const on = Music.active() && !Music.suppressed, vol = Math.max(0, Math.min(1, S.musicVolume / 100 * Music.level));
  if (S.musicSource === 'youtube' && YTP.ready) { try { const d = YTP.player.getVideoData() || {}, st = YTP.player.getPlayerState(); return { src: 'yt', id: d.video_id || '', t: YTP.player.getCurrentTime() || 0, on: on && (st === 1 || st === 3), vol }; } catch { return null; } }
  if (S.musicSource === 'files' && Music.audio) { const f = Music.files[Music.order ? Music.order[Music.idx] : 0]; return { src: 'file', id: f ? f.name + '|' + f.size : '', t: Music.audio.currentTime || 0, on: on && !Music.audio.paused, vol }; }
  if (S.musicSource === 'radio') return { src: 'radio', id: S.radioUrl || '', t: 0, on, vol };
  return { src: 'none', on: false };
};
// więcej szczegółów dla ekranu w drugim pokoju: napisy w filmach, ramki, podpis źródła, karty miejsc i przejazdy, następne zdjęcie
const castStateR2 = castState;
castState = function () {
  const r = castStateR2(), s = Show.on && slides[Show.idx];
  if (!r || !s) return r;
  try {
    if (s.items) {
      r.subs = s.items.map(x => x.kind === 'video' && typeof subsOf === 'function' && subsOf(x).length ? subsOf(x).map(c => [c.s, c.e, subText(c)]) : null);
      r.frs = s.items.map(x => typeof frameOn === 'function' && frameOn(x) ? frameLines(x) : null);
      const tg = srcTagOf(s.items[0]); if (tg) { r.tag = tg; r.tagPos = S.srcTagPos || 'br'; }
      const nx = slides[Show.idx + 1]; if (nx && nx.items) r.nx = nx.items.filter(x => x.kind === 'image').map(x => x.key);
    } else if (r.card) {
      if (s.type === 'place' && s.p) { const w = pcWx(s.p); r.card.title = s.town; r.card.sub = [flagOf(s.p.info.cc), s.p.info.country].filter(Boolean).join(' '); r.card.sub2 = [pcDate(s.p), w ? `${wxIcon(w.c)} ${w.t}°C` : ''].filter(Boolean).join('  ·  '); r.card.fact = s.p.fact || ''; }
      else if (s.type === 'travel' && s.h) { r.card.title = `${s.h.from || ''} → ${s.h.to || ''}`; r.card.sub = s.h.modes.map(m => TRAVEL_MODES[m][0]).join(' → '); r.card.sub2 = hopSub(s.h); }
      else if (s.type === 'title') { const d0 = dayList[0] ? parseYmd(dayList[0].key) : null; if (d0) r.card.sub2 = `${d0.getDate()} ${MON[d0.getMonth()]} ${d0.getFullYear()}`; }
    }
  } catch { }
  return r;
};
// okno z instrukcją + lista połączonych urządzeń
async function openRoom2() {
  let info = {}; try { info = await (await fetch('/api/info')).json(); } catch { }
  const addr = `http://${Remote.ip()}:${location.port || 8765}/tv`;
  const b = openModal();
  b.innerHTML = `<h3>📺 Drugi pokój — ten sam pokaz na drugim telewizorze</h3>
    <p>Główny telewizor jak zwykle: <b>laptop przez HDMI</b>. W drugim pokoju telewizor ze <b>Stickiem</b> (Fire TV, Android TV / Google TV), Smart TV z przeglądarką albo drugi laptop — wszystko w tej samej sieci Wi-Fi.</p>
    <ol class="r2steps">
      <li><b>Fire TV Stick:</b> otwórz przeglądarkę <b>Silk</b> (albo „Amazon Silk” z Appstore). <b>Android TV / Google TV:</b> zainstaluj z Google Play przeglądarkę <b>TV Bro</b>. Smart TV — wbudowana przeglądarka. Laptop — Chrome lub Edge.</li>
      <li>Wpisz adres: <span class="castaddr selectable">${addr}</span></li>
      <li>Wpisz kod: <b class="castpin">${info.tvPin || '—'}</b> (zapamięta się — następnym razem połączy się sam)</li>
      <li>Naciśnij <b>OK</b> na pilocie Sticka (albo kliknij) — włączy się dźwięk i pełny ekran.</li>
    </ol>
    <p class="hint">Drugi pokój pokazuje dokładnie to, co główny: zdjęcia i filmy (z dźwiękiem), muzykę w tym samym miejscu utworu, przerwy i ogłoszenia, życzenia, napisy w filmach, ramki, karty miejsc. Sterujesz jak zawsze — laptop, telefon-pilot, pilot Bluetooth; drugi pokój idzie za nimi sam. Zdjęć nie trzeba nigdzie kopiować — idą z laptopa przez Wi-Fi.</p>
    <div class="r2list" id="r2L"></div>
    <div class="row" style="justify-content:flex-end"><button class="btn small" data-close>Zamknij</button></div>`;
  const L = b.querySelector('#r2L');
  const ms = { ok: '🔊 gra', load: '⏳ wczytuje muzykę', off: '', err: '⚠ nie odtwarza utworu', muted: '🔇 wyciszone — naciśnij OK na pilocie Sticka', blocked: '👆 naciśnij OK na pilocie Sticka' };
  const tick = async () => {
    if (!b.isConnected || $('#modal').hidden) return;
    let list = []; try { list = ((await (await fetch(`/native/tvclients?t=${NATIVE.token}`)).json()).list) || []; } catch { }
    L.innerHTML = list.length ? '' : '<p class="hint">Jeszcze żadne urządzenie się nie połączyło.</p>';
    for (const d of list) { const r = document.createElement('p'); r.className = 'r2dev'; r.textContent = `✓ ${d.name} — połączony${d.audio ? ' · dźwięk włączony' : ' · bez dźwięku'}${ms[d.ms] ? ' · ' + ms[d.ms] : ''}`; L.append(r); }
    setTimeout(tick, 1500);
  };
  tick();
}
(() => {
  const ca = $('#sCast'); if (!ca || !NATIVE) return;
  const x = document.createElement('button'); x.className = 'btn small'; x.id = 'sRoom2'; x.type = 'button'; x.style.justifySelf = 'start';
  x.textContent = '📺 Drugi pokój — ten sam pokaz na drugim telewizorze (Stick, Smart TV)'; x.onclick = openRoom2;
  ca.after(x);
})();
// panel pokazu na laptopie: znaczek, że drugi pokój jest połączony
heartbeat(() => {
  const st = $('#cStatus'); if (!st || !Show.on) return;
  let p = $('#cRoom2'); if (!p) { p = document.createElement('button'); p.id = 'cRoom2'; p.type = 'button'; p.className = 'btn small ghost'; p.onclick = openRoom2; st.after(p); }
  const n = ROOM2.list.length; p.hidden = document.body.classList.contains('castmode');
  p.textContent = n ? `📺 drugi pokój ✓${n > 1 ? ' ×' + n : ''}` : '📺 drugi pokój';
});


/* =========================================================
   Połącz pokazy w nowy: np. „moje + od gości” i „od fotografa” → jeden nowy pokaz z wybranymi materiałami.
   Stare pokazy zostają bez zmian. Pliki na dysku nie są kopiowane — nowy pokaz korzysta z tych samych folderów.
   ========================================================= */
function projGet(id, k, d) { const pre = id === 'default' ? 'pw.' : `pw.p_${id}.`; try { const v = localStorage.getItem(pre + k); return v == null ? d : JSON.parse(v); } catch { return d; } }
async function projMerge(ids, mainId, name, mode) {
  const order = [...ids.filter(i => i !== mainId), mainId];   // pokaz główny na końcu — jego ustawienia wygrywają
  const main = projList().find(p => p.id === mainId) || {};
  const S2 = { ...projGet(mainId, 'settings', {}) };
  // ustawienia przypisane do folderów i miejsc — z wszystkich pokazów
  for (const id of order) {
    const s = projGet(id, 'settings', {});
    for (const k of ['srcTags', 'hops', 'pcards']) if (s[k]) S2[k] = { ...(S2[k] || {}), ...s[k] };
    if (s.hopsX && id !== mainId) S2.hopsX = [...(S2.hopsX || []), ...s.hopsX.filter(x => !(S2.hopsX || []).some(y => y.id === x.id))];
  }
  const s0 = projGet(mainId, 'settings', {}); for (const k of ['srcTags', 'hops', 'pcards']) if (s0[k]) S2[k] = { ...S2[k], ...s0[k] };
  const O2 = {}, OFF2 = {}, GF = {}, folders = [], wishes = [];
  let music = '';
  for (const id of order) {
    for (const [k, v] of Object.entries(projGet(id, 'overrides', {}))) O2[k] = { ...(O2[k] || {}), ...v };
    Object.assign(OFF2, projGet(id, 'offsets', {}));
    Object.assign(GF, projGet(id, 'guestFrom', {}));
    for (const f of projGet(id, 'folders', [])) if (f && f.dir && !folders.some(x => x.dir === f.dir)) folders.push(f);
    for (const w of projGet(id, 'wishes', [])) if (!wishes.some(x => x.id === w.id)) wishes.push(w);
    const m = projGet(id, 'musicFolder', ''); if (m && (id === mainId || !music)) music = m;
  }
  if (mode === 'fav' || mode === 'none') S2.mergeInit = mode; else delete S2.mergeInit;
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5), pre = `pw.p_${id}.`;
  const l = projList(); l.push({ id, name: name || 'Połączony pokaz', type: main.type || 'inne', created: Date.now() }); LSG.set('projects', l);
  try {
    localStorage.setItem(pre + 'settings', JSON.stringify(S2));
    localStorage.setItem(pre + 'overrides', JSON.stringify(O2));
    localStorage.setItem(pre + 'offsets', JSON.stringify(OFF2));
    localStorage.setItem(pre + 'folders', JSON.stringify(folders));
    if (music) localStorage.setItem(pre + 'musicFolder', JSON.stringify(music));
    if (Object.keys(GF).length) localStorage.setItem(pre + 'guestFrom', JSON.stringify(GF));
    if (wishes.length) localStorage.setItem(pre + 'wishes', JSON.stringify(wishes));
  } catch (e) { toast('Nie udało się zapisać nowego pokazu: ' + (e.message || e)); return; }
  // komentarze głosowe
  for (const oid of order) for (const [k, v] of Object.entries(projGet(oid, 'overrides', {}))) if (v && v.voice) { try { const b = await idb.get('disp', `voice:${oid}:${k}`); if (b) await idb.put('disp', `voice:${id}:${k}`, b); } catch { } }
  toast(`Otwieram nowy pokaz „${name}” (${pl(folders.length, 'folder', 'foldery', 'folderów')})…`);
  setTimeout(() => projSwitch(id), 700);
}
function openMerge() {
  const all = projList(); if (all.length < 2) { toast('Potrzebne są co najmniej dwa pokazy.'); return; }
  const b = openModal(); b.classList.add('wide');
  b.innerHTML = `<h3>🔗 Połącz pokazy w nowy</h3>
    <p class="hint">Np. pokaz z Twoimi zdjęciami i od gości + pokaz ze zdjęciami od fotografa → jeden nowy pokaz. Stare pokazy zostają bez zmian, pliki na dysku nie są kopiowane. Ulubione, ukryte, obroty, poprawki godzin, napisy, ramki i podpisy źródeł przechodzą do nowego.</p>
    <div class="mgl" id="mgL"></div>
    <label class="field"><span>Ustawienia, motyw, części, plansze i muzyka z pokazu</span><select id="mgMain"></select></label>
    <label class="field"><span>Nazwa nowego pokazu</span><input type="text" id="mgName" maxlength="60"></label>
    <div class="field"><span>Które zdjęcia i filmy</span>
      <label class="chk"><input type="radio" name="mgMode" value="all" checked> <span><b>Wszystkie</b> — to, co było ukryte w starych pokazach, zostaje ukryte</span></label>
      <label class="chk"><input type="radio" name="mgMode" value="fav"> <span><b>Tylko ulubione ⭐</b> z połączonych pokazów — reszta ukryta (można ją przywrócić)</span></label>
      <label class="chk"><input type="radio" name="mgMode" value="none"> <span><b>Wybiorę sam</b> — na start wszystko ukryte, w „Szybkim przeglądzie” klawiszem <b>H</b> przywracasz wybrane</span></label>
    </div>
    <p class="hint">Wybieranie najszybciej: <b>Szybki przegląd</b> (nad zdjęciami) → strzałki ← →, <b>H</b> ukryj / przywróć, <b>U</b> ulubione. W pokazie są tylko nieukryte.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn small ghost" data-close>Anuluj</button><button class="btn small primary" id="mgGo" type="button">Połącz i otwórz</button></div>`;
  const L = b.querySelector('#mgL'), sel = b.querySelector('#mgMain'), nm = b.querySelector('#mgName');
  const info = id => { const f = projGet(id, 'folders', []), o = projGet(id, 'overrides', {}); const fav = Object.values(o).filter(x => x && x.fav).length, hid = Object.values(o).filter(x => x && x.hidden).length; return `${pl(f.length, 'folder', 'foldery', 'folderów')}${f.length ? ': ' + f.map(x => x.name).join(', ') : ''} · ⭐ ${fav} · ukrytych ${hid}`; };
  for (const p of all) {
    const r = document.createElement('label'); r.className = 'chk mgrow';
    r.innerHTML = '<input type="checkbox"> <span><b></b><small></small></span>';
    r.querySelector('input').value = p.id; r.querySelector('input').checked = p.id === PROJ;
    r.querySelector('b').textContent = p.name; r.querySelector('small').textContent = info(p.id);
    L.append(r);
  }
  const chosen = () => [...L.querySelectorAll('input:checked')].map(i => i.value);
  let auto = true;
  nm.oninput = () => { auto = false; };
  nm.addEventListener('keydown', e => e.stopPropagation());
  const upd = () => {
    const ids = chosen(), prev = sel.value;
    sel.replaceChildren(...ids.map(id => { const o = document.createElement('option'); o.value = id; o.textContent = (all.find(p => p.id === id) || {}).name; return o; }));
    sel.value = ids.includes(prev) ? prev : (ids.includes(PROJ) ? PROJ : ids[0] || '');
    if (auto) nm.value = ids.length > 1 ? ids.map(id => (all.find(p => p.id === id) || {}).name).join(' + ').slice(0, 60) : '';
    b.querySelector('#mgGo').disabled = ids.length < 2;
  };
  L.onchange = upd; upd();
  b.querySelector('#mgGo').onclick = () => {
    const ids = chosen(); if (ids.length < 2) return;
    const mode = (b.querySelector('input[name=mgMode]:checked') || {}).value || 'all';
    closeModal(); projMerge(ids, sel.value, nm.value.trim() || 'Połączony pokaz', mode);
  };
}
// pierwszy start połączonego pokazu: „tylko ulubione” / „wybiorę sam” — gdy wszystkie foldery są już wczytane
if (S.mergeInit) (() => {
  const t0 = Date.now(); let last = -1, stable = 0;
  const iv = setInterval(() => {
    const n = items.length, srcs = new Set(items.map(x => x.source)), allIn = NF.folders.every(f => srcs.has(f.name));
    stable = n === last && n > 0 ? stable + 1 : 0; last = n;
    if (!((stable >= 4 && allIn) || (stable >= 8 && n > 0) || Date.now() - t0 > 90000)) return;
    clearInterval(iv);
    const mode = S.mergeInit; delete S.mergeInit; saveS();
    if (!n) return;
    let hid = 0;
    for (const it of items) { const o = O[it.key] || {}; if (mode === 'none' || !o.fav) { if (!o.hidden) { ov(it.key).hidden = true; hid++; } } }
    saveO(); refresh();
    toast(mode === 'fav' ? `W pokazie zostały ulubione (${items.filter(x => !(O[x.key] || {}).hidden).length}). Resztę przywrócisz w „Szybkim przeglądzie” klawiszem H.` : 'Wszystko ukryte — w „Szybkim przeglądzie” przywracasz klawiszem H to, co ma być w pokazie.', 9000);
  }, 1000);
})();
const openProjectsMG = openProjects;
openProjects = function (...a) {
  const r = openProjectsMG.apply(this, a);
  const list = $('#pList'); if (!list || projList().length < 2) return r;
  const x = document.createElement('button'); x.type = 'button'; x.className = 'btn small'; x.id = 'pMerge'; x.style.justifySelf = 'start'; x.style.marginTop = '6px';
  x.textContent = '🔗 Połącz pokazy w nowy (wybrane materiały ze wszystkich)'; x.onclick = () => { closeModal(); openMerge(); };
  (list.parentNode.querySelector('.pager[data-for="proj"]') || list).after(x);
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
