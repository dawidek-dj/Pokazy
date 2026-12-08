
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
