
/* =========================================================
   1) „Rozpocznij pokaz”, gdy pokaz był już włączony: wznów czy od początku? Muzyka wraca w tym samym miejscu utworu.
   2) Muzyka zapasowa z folderu, gdy YouTube nie działa (słaby internet) — przełącza się sama.
   3) Pilot w telefonie: adres laptopa odświeżany po zmianie sieci, sprawdzanie i naprawa zapory Windows, podpowiedzi.
   ========================================================= */
const baseName = p => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;

/* ---------- 1. wznów czy od początku + pozycja muzyki ---------- */
function musicNow() {
  try {
    if (S.musicSource === 'youtube' && YTP.ready && YTP.player) { const yi = Music.ytInfo(), d = YTP.player.getVideoData() || {}; return { src: 'youtube', yt: yi && yi.i >= 0 ? yi.i : null, pos: Math.floor(YTP.player.getCurrentTime() || 0), title: cleanTitle(d.title || Music.title || '') }; }
    if (S.musicSource === 'files' && Music.audio) { const f = Music.files[Music.order[Music.idx]]; return { src: 'files', file: f ? f.name : null, pos: Math.floor(Music.audio.currentTime || 0), title: cleanTitle(Music.title || (f ? f.name.replace(/\.[^.]+$/, '') : '')) }; }
  } catch { }
  return null;
}
const saveSession48 = saveSession;
saveSession = function () {
  saveSession48();
  const s = LS.get('session', null), m = musicNow();
  if (s && s.active && m) { s.music = { ...(s.music || {}), ...m, on: Music.on }; LS.set('session', s); }
};
const endSession48 = endSession;
endSession = function () {
  const prev = LS.get('session', null), m = (Show.on && musicNow()) || (prev && prev.music) || null;
  endSession48();
  if (m) { const s = LS.get('session', {}) || {}; s.music = m; LS.set('session', s); }
};
// wznowienie muzyki od zapamiętanego miejsca (po starcie odtwarzania — jedno przewinięcie)
const MRES = { at: null, until: 0 };
heartbeat(() => {
  if (MRES.at == null) return;
  if (Date.now() > MRES.until) { MRES.at = null; return; }
  try {
    if (S.musicSource === 'youtube' && YTP.ready && YTP.player && YTP.player.getPlayerState() === 1) { if ((YTP.player.getCurrentTime() || 0) < MRES.at - 3) YTP.player.seekTo(MRES.at, true); MRES.at = null; }
    else if (S.musicSource === 'files' && Music.audio && !Music.audio.paused && Music.audio.readyState >= 1) { if (Music.audio.currentTime < MRES.at - 3) Music.audio.currentTime = MRES.at; MRES.at = null; }
  } catch { MRES.at = null; }
});
function musicPlayedThisRun() { return !!((S.musicSource === 'youtube' && YTP.everPlayed) || (S.musicSource === 'files' && Music.started && Music.audio && Music.audio.src)); }
function prepMusic(resume) {
  const m = (LS.get('session', null) || {}).music;
  if (resume) {
    if (musicPlayedThisRun()) return;            // ten sam przebieg programu — muzyka i tak wznowi się z pauzy
    if (m && m.src === S.musicSource) {
      if (m.src === 'youtube' && m.yt != null) Music.resumeYT = m.yt;
      if (m.src === 'files' && m.file) Music.resumeFile = m.file;
      if (m.pos > 5) { MRES.at = m.pos; MRES.until = Date.now() + 60000; }
    }
  } else {
    Music.resumeYT = null; Music.resumeFile = null; MRES.at = null;
    if (S.musicSource === 'youtube') YTP.cur = null;  // playlista od pierwszego utworu
    if (S.musicSource === 'files') Music.started = false;
  }
}
// element, od którego da się zacząć: jeśli sam jest poza pokazem — najbliższy następny w pokazie
function showTarget(it) { if (!it) return null; if (it.inShow) return it; return showList.find(x => x.t >= it.t) || showList[showList.length - 1] || null; }
function startFrom(it) { const t = showTarget(it); if (!t) return; prepMusic(true); askStart(slideIndexOfItem(t)); }
function openStartChoice(si, it, sel) {
  const b = openModal();
  const n = slides.filter(s => s.items).length, num = i => slides.slice(0, i + 1).filter(s => s.items).length;
  const m = (LS.get('session', null) || {}).music, mus = m && m.src === S.musicSource && S.musicSource !== 'none';
  const st = sel ? showTarget(sel) : null, ssi = st ? slideIndexOfItem(st) : -1;
  b.innerHTML = `<h3>▶ Rozpocznij pokaz</h3>
    ${it ? `<p>Ten pokaz był już włączony — zatrzymał się na zdjęciu z <b>${fmtHM(it.t)}</b> (${num(si)} z ${n}).</p>` : ''}
    ${it ? `<button class="choice" data-c="resume" type="button"><b>▶ Wznów od ${fmtHM(it.t)}</b><span class="rsm"></span></button>` : ''}
    ${st ? `<button class="choice" data-c="sel" type="button"><b>🎯 Od zaznaczonego: ${fmtHM(st.t)}</b><span></span></button>` : ''}
    <button class="choice" data-c="start" type="button"><b>⟲ Od początku</b><span>Pokaz od pierwszego slajdu${S.musicSource !== 'none' ? ', muzyka od pierwszego utworu' : ''}.</span></button>
    <div class="row" style="justify-content:flex-end;margin-top:6px"><button class="btn small ghost" data-close>Anuluj</button></div>`;
  const rsm = b.querySelector('.rsm');
  if (rsm) rsm.textContent = mus ? (m.title ? `Muzyka wróci: ♪ „${m.title}” od ${Math.floor(m.pos / 60)}:${String(m.pos % 60).padStart(2, '0')}` : 'Muzyka wróci w tym samym miejscu utworu.') : 'Dalej od tego samego miejsca.';
  if (st) b.querySelector('[data-c=sel] span').textContent = `${st.name}${st !== sel ? ' (zaznaczony plik jest poza pokazem — najbliższy następny)' : ''} · ${num(ssi)} z ${n}`;
  const rs = b.querySelector('[data-c=resume]'); if (rs) rs.onclick = () => { closeModal(); prepMusic(true); askStart(si); };
  const sb = b.querySelector('[data-c=sel]'); if (sb) sb.onclick = () => { closeModal(); prepMusic(true); askStart(ssi); };
  b.querySelector('[data-c=start]').onclick = () => { closeModal(); prepMusic(false); askStart(0); };
  (rs || sb).classList.add('def');
  setTimeout(() => { const f = b.querySelector('.choice.def'); if (f) f.focus(); }, 30);
}
$('#startBtn').onclick = () => {
  const pos = LS.get('pos', null), it = pos && byKey.get(pos.key);
  const si = it && it.inShow ? slideIndexOfItem(it) : 0;
  const sel = Drawer.key && byKey.get(Drawer.key) && tiles.get(Drawer.key) ? byKey.get(Drawer.key) : null;
  if (si > 0 || sel) openStartChoice(si, si > 0 ? it : null, sel); else { prepMusic(false); askStart(0); }
};

/* ---------- menu pod prawym przyciskiem na zdjęciu w siatce ---------- */
const CTX = { at: 0 };
function closeCtx(e) { if (e && e.type === 'scroll' && Date.now() - CTX.at < 600) return; if (e && e.type === 'blur' && e.target !== window) return; const m = $('#ctxMenu'); if (m) m.remove(); }
function openCtx(it, x, y) {
  closeCtx();
  const o = O[it.key] || {}, v = vers()[0];
  const m = document.createElement('div'); m.id = 'ctxMenu'; m.className = 'ctxmenu'; m.setAttribute('role', 'menu');
  const rows = [
    ['play', `▶ Odtwórz pokaz od tego miejsca${it.inShow ? '' : ' (najbliższe w pokazie)'}`],
    ['review', '⚡ Szybki przegląd od tego miejsca'],
    '-',
    ['hide', it.inShow ? '👁 Schowaj z pokazu' : '👁 Przywróć do pokazu', 'H'],
    ['fav', o.fav ? '★ Usuń z ulubionych' : '☆ Dodaj do ulubionych', 'U'],
    ['rej', o.rej ? '✕ Zdejmij „do odrzucenia”' : '✕? Oznacz do odrzucenia', 'X'],
    ...(v ? [['ver', `🏠 ${verIn(it, v.id) ? 'Bez tego w' : 'Dodaj do'} „${v.name}”`, 'W']] : []),
    '-',
    ['cmp', '⧉ Porównaj z kopią', 'K'],
    ['del', '🗑 Usuń…', 'Del'],
  ];
  for (const r of rows) {
    if (r === '-') { m.append(Object.assign(document.createElement('hr'))); continue; }
    const bt = document.createElement('button'); bt.type = 'button'; bt.dataset.a = r[0]; bt.setAttribute('role', 'menuitem');
    bt.innerHTML = '<span></span><kbd></kbd>'; bt.firstChild.textContent = r[1]; bt.lastChild.textContent = r[2] || '';
    m.append(bt);
  }
  m.onclick = e => {
    const bt = e.target.closest('button'); if (!bt) return; closeCtx();
    const a = bt.dataset.a;
    if (a === 'play') startFrom(it);
    else if (a === 'review') Review.open(it.key);
    else if (a === 'hide') gridAct('h', it);
    else if (a === 'fav') { toggleFav(it); Drawer.render(); }
    else if (a === 'rej') gridAct('x', it);
    else if (a === 'ver') gridAct('w', it);
    else if (a === 'cmp') openDupPanel(it, 'cmp');
    else if (a === 'del') openDupPanel(it, 'del');
  };
  document.body.append(m); CTX.at = Date.now();
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + 'px';
  m.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + 'px';
  m.querySelector('button').focus();
}
$('#timeline').addEventListener('contextmenu', e => {
  const t = e.target.closest('.tile'); if (!t) return;
  const it = byKey.get(t.dataset.key); if (!it) return;
  e.preventDefault();
  if (Drawer.key !== it.key) Drawer.open(it.key);
  openCtx(it, e.clientX, e.clientY);
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('#ctxMenu')) closeCtx(); }, true);
document.addEventListener('keydown', e => {
  const m = $('#ctxMenu'); if (!m) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeCtx(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); e.stopImmediatePropagation();
    const L = [...m.querySelectorAll('button')], i = L.indexOf(document.activeElement);
    L[(i + (e.key === 'ArrowDown' ? 1 : -1) + L.length) % L.length].focus();
  }
}, true);
for (const ev of ['scroll', 'wheel', 'resize', 'blur']) addEventListener(ev, closeCtx, true);
{ const rb = $('#resumeBtn'); if (rb) rb.addEventListener('click', () => prepMusic(true), true); }

/* ---------- 2. muzyka zapasowa, gdy YouTube nie działa ---------- */
const FB = { active: false, stallT: 0, busy: false };
const fbDir = () => S.fbMusic || NF.musicFolder || '';
async function musicFallback(why) {
  if (FB.active || FB.busy || S.musicSource !== 'youtube') return false;
  const dir = fbDir();
  if (!dir || !window.__scanFolder) {
    if (Show.on) alertPulse('ytfb', 'crit', 'YouTube nie działa, a nie ma muzyki zapasowej. Ustaw ją w panelu „Muzyka” → „Muzyka zapasowa”.', 120000);
    return false;
  }
  FB.busy = true;
  try {
    let fs = []; try { fs = await window.__scanFolder(dir, 'audio'); } catch { }
    if (!fs.length) { if (Show.on) alertPulse('ytfb', 'crit', `YouTube nie działa, a w folderze „${baseName(dir)}” nie ma muzyki.`, 120000); return false; }
    FB.active = true; FB.why = why;
    try { YTP.player && YTP.player.stopVideo(); } catch { }
    Music.setFiles(fs); Music.started = false;
    const r = [...$$('input[name=msrc]')].find(x => x.value === 'files');
    if (r) { r.checked = true; r.onchange(); } else { S.musicSource = 'files'; saveS(); Music.switchSource && Music.switchSource(); }
    const msg = `YouTube nie działa (${why === 'stall' ? 'zatrzymał się — słaby internet' : 'brak połączenia'}) — gra muzyka zapasowa z folderu „${baseName(dir)}”.`;
    flash('🎵 ' + msg);
    alertPulse('ytfb', 'warn', msg + ' Powrót: panel „Muzyka” → „Wróć do YouTube”.', 90000);
    updFbUI();
    return true;
  } finally { FB.busy = false; }
}
function fbBackToYT() {
  const r = [...$$('input[name=msrc]')].find(x => x.value === 'youtube');
  FB.active = false; FB.stallT = 0; YTP.cur = null;
  if (r) { r.checked = true; r.onchange(); }
  updFbUI();
}
const ytFail48 = Music.ytFail;
Music.ytFail = function (code) {
  const st0 = YTP.stage, r = ytFail48.call(this, code);
  if (YTP.stage === st0) musicFallback('error');       // wszystkie sposoby odtwarzania zawiodły
  return r;
};
const startYT48 = Music.startYT;
Music.startYT = async function (...a) {
  const r = await startYT48.apply(this, a);
  if (S.musicSource === 'youtube' && !(window.YT && window.YT.Player)) musicFallback('offline');   // nie da się nawet połączyć z YouTube
  return r;
};
// w trakcie pokazu: YouTube „mieli” (buforuje) dłużej niż 20 s — przełącz na zapasową
heartbeat(() => {
  if (!Show.on || S.musicSource !== 'youtube' || !Music.on || Music.suppressed || (typeof MV !== 'undefined' && MV.on) || !YTP.player || !YTP.everPlayed) { FB.stallT = 0; return; }
  let st = 1; try { st = YTP.player.getPlayerState(); } catch { }
  if (st === 3 || st === -1) { if (!FB.stallT) FB.stallT = Date.now(); else if (Date.now() - FB.stallT > 20000) { FB.stallT = 0; musicFallback('stall'); } }
  else FB.stallT = 0;
});
function updFbUI() {
  const box = $('#fbBox'); if (!box) return;
  const dir = fbDir();
  box.querySelector('#fbInfo').textContent = dir ? `Folder: „${baseName(dir)}”${S.fbMusic ? '' : ' (folder z muzyką)'} — przełączy się sam, gdy YouTube nie zagra albo się zatnie.` : 'Nie ustawiono — gdy YouTube nie zadziała, będzie cisza.';
  const back = $('#fbBack'); if (back) back.hidden = !(FB.active || (S.musicSource === 'files' && S.ytUrl && FB.why));
}
(() => {
  const yt = $('#mYT'), mf = $('#mFiles'); if (!yt || !mf) return;
  const box = document.createElement('div'); box.className = 'field fbbox'; box.id = 'fbBox';
  box.innerHTML = `<span>Muzyka zapasowa — gdy YouTube nie działa (np. słaby internet)</span>
    <div class="row" style="flex-wrap:wrap;gap:6px">${window.native ? '<button class="btn small" id="fbPick" type="button">📁 Wybierz folder z muzyką</button>' : ''}<button class="btn small ghost" id="fbTest" type="button">Sprawdź</button></div>
    <p class="hint" id="fbInfo"></p>
    <p class="hint">Twoje pliki MP3/M4A (np. kupione albo z płyt). Ten folder jedzie też z projektem na pendrive / iPada.</p>`;
  yt.append(box);
  const back = document.createElement('button'); back.className = 'btn small primary'; back.id = 'fbBack'; back.type = 'button'; back.hidden = true;
  back.textContent = '↩ Wróć do YouTube'; back.onclick = fbBackToYT; mf.append(back);
  const pk = box.querySelector('#fbPick');
  if (pk) pk.onclick = async () => {
    const d = await NATIVE.pickFolder(); if (!d) return;
    let n = 0; try { n = (await window.__scanFolder(d, 'audio')).length; } catch { }
    if (!n) { toast('W tym folderze nie ma plików muzycznych.'); return; }
    S.fbMusic = d; saveS(); updFbUI(); toast(`Muzyka zapasowa: ${pl(n, 'utwór', 'utwory', 'utworów')} z „${baseName(d)}”.`);
  };
  box.querySelector('#fbTest').onclick = async () => {
    const d = fbDir(); if (!d) { toast('Najpierw wybierz folder z muzyką zapasową.'); return; }
    let n = 0; try { n = (await window.__scanFolder(d, 'audio')).length; } catch { }
    toast(n ? `✓ Muzyka zapasowa gotowa: ${pl(n, 'utwór', 'utwory', 'utworów')}.` : 'W folderze nie ma muzyki.');
  };
  updFbUI();
})();

/* ---------- 3. pilot w telefonie: zmiana sieci, zapora Windows, podpowiedzi ---------- */
const RN = { t: 0, chk: null, chkAt: 0, busy: false };
const qrShown = () => !$('#modal').hidden && !!$('#modalBox .qr');
heartbeat(() => {
  if (!Remote.ok || RN.busy) return;
  const iv = qrShown() ? 4000 : 15000; if (Date.now() - RN.t < iv) return;
  RN.t = Date.now(); RN.busy = true;
  fetch('/api/info', { cache: 'no-store' }).then(r => r.json()).then(d => {
    const ips = d.ips || [], a = ips.map(x => x.ip).join(), b = Remote.ips.map(x => x.ip).join();
    if (a === b) return;
    const old = Remote.ip(); Remote.ips = ips;
    if (Remote.ip() !== old) {
      RN.chk = null;
      toast(`Laptop jest teraz w innej sieci (${Remote.ip()}). Telefon musi zeskanować nowy kod — „Pilot w telefonie”.`, 9000);
      if (qrShown()) openRemote();
    }
  }).catch(() => { }).finally(() => { RN.busy = false; });
});
async function netCheck(force) {
  if (!NATIVE || NATIVE.platform !== 'win32') return null;
  if (!force && RN.chk && Date.now() - RN.chkAt < 60000) return RN.chk;
  try { RN.chk = await (await fetch(`/native/netcheck?t=${NATIVE.token}`, { cache: 'no-store' })).json(); RN.chkAt = Date.now(); } catch { RN.chk = null; }
  return RN.chk;
}
const catPL = c => c === 'Public' ? 'publiczna' : c === 'Private' ? 'prywatna' : c === 'Domain' ? 'firmowa' : c;
function renderNetBox(box, c) {
  if (!c || c.na) { box.hidden = true; return; }
  box.hidden = false;
  if (!c.ok) {
    box.className = 'netbox'; box.innerHTML = '<b>Nie udało się sprawdzić zapory Windows.</b> <small class="hint"></small><div class="row" style="margin-top:8px;gap:6px"><button class="btn small" id="netFix" type="button">🛠 Mimo to napraw połączenie z telefonem</button><button class="btn small ghost" id="netRe" type="button">↻ Sprawdź ponownie</button></div>';
    box.querySelector('small').textContent = c.err ? 'Szczegóły: ' + c.err : '';
    box.querySelector('#netRe').onclick = async () => { box.textContent = 'Sprawdzam zaporę Windows…'; renderNetBox(box, await netCheck(true)); };
    bindFix(box); return;
  }
  const nets = (c.nets || []).map(n => `„${n.name || n.alias}” (sieć ${catPL(n.cat)})`).join(', ') || 'brak';
  if (c.problem && Remote.clients > 0 && !c.blocked) {   // telefon właśnie jest połączony — w tej sieci działa
    box.className = 'netbox ok'; box.innerHTML = '✓ Telefon jest połączony — w tej sieci zapora go przepuszcza. <small class="hint" style="display:block;margin-top:6px">W innych sieciach (np. u kogoś w domu albo na hotspocie) Windows może go blokować.</small><div class="row" style="margin-top:8px"><button class="btn small" id="netFix" type="button">🛠 Zezwól też w innych sieciach</button></div>';
    bindFix(box); return;
  }
  if (!c.problem) { box.className = 'netbox ok'; box.innerHTML = `✓ Zapora Windows przepuszcza telefon w tej sieci: <span></span>`; box.querySelector('span').textContent = nets; return; }
  box.className = 'netbox bad';
  box.innerHTML = `<b>⚠ Zapora Windows blokuje telefon</b> w tej sieci: <span></span>.<br>${c.blocked ? 'Kiedyś przy pytaniu zapory wybrano „Anuluj”/„Blokuj”.' : 'Nowe sieci (u kogoś w domu, hotspot telefonu) Windows zwykle ustawia jako publiczne — a pilot był dozwolony tylko w prywatnych.'}
    <div class="row" style="margin-top:8px"><button class="btn small primary" id="netFix" type="button">🛠 Napraw połączenie z telefonem</button></div><small class="hint">Windows zapyta o zgodę administratora — kliknij „Tak”.</small>`;
  box.querySelector('span').textContent = nets;
  bindFix(box);
}
function bindFix(box) {
  const btn0 = box.querySelector('#netFix'); if (!btn0) return;
  btn0.onclick = async () => {
    const btn = box.querySelector('#netFix'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Czekam na okno Windows — kliknij w nim „Tak”…';
    let hm = box.querySelector('.fixhint'); if (!hm) { hm = document.createElement('p'); hm.className = 'hint fixhint'; box.append(hm); } hm.textContent = 'Okna Pokazów zminimalizują się na chwilę. Jeśli okna Windows nie widać — kliknij migającą ikonę (tarcza) na pasku zadań.';
    let r = null; try { r = await (await fetch(`/native/netfix?t=${NATIVE.token}`, { method: 'POST' })).json(); } catch (e) { r = { ok: false, err: String(e.message || e) }; }
    { const hm = box.querySelector('.fixhint'); if (hm) hm.remove(); }
    if (r && r.ok) {
      RN.chk = r.check && r.check.ok ? r.check : null; RN.chkAt = Date.now();
      box.className = 'netbox ok'; box.innerHTML = '✓ <b>Naprawione.</b> Zapora Windows przepuszcza teraz telefon w każdej sieci. Na telefonie odśwież stronę pilota albo zeskanuj kod jeszcze raz.';
      toast('✓ Naprawione — telefon może się połączyć.', 6000); return;
    }
    btn.disabled = false; btn.textContent = label;
    const why = r && r.cancelled ? 'Anulowano okno Windows — bez kliknięcia „Tak” zapora zostaje bez zmian.' : (r && r.err) || 'Nieznany błąd.';
    let m = box.querySelector('.fixmsg'); if (!m) { m = document.createElement('p'); m.className = 'fixmsg warn'; box.append(m); }
    m.textContent = 'Nie udało się: ' + why + (r && r.check && r.check.problem ? ' Zapora nadal blokuje telefon.' : '');
  };
}
function decorateRemote(b) {
  if (!b.querySelector('.qr') || b.querySelector('.netbox')) return;
  const li = b.querySelectorAll('ol.steps li')[1];
  if (li) li.innerHTML = 'Gdy Windows zapyta o zaporę dla „Pokazy”, zaznacz <b>obie</b> sieci — prywatne i publiczne. Jeśli niżej jest ostrzeżenie — kliknij „Napraw”.';
  const box = document.createElement('div'); box.className = 'netbox'; box.hidden = !(NATIVE && NATIVE.platform === 'win32'); box.textContent = 'Sprawdzam zaporę Windows…';
  const tips = document.createElement('details'); tips.className = 'nettips';
  tips.innerHTML = `<summary>Telefon się nie łączy albo się rozłącza?</summary><ol>
    <li><b>Wyłącz dane komórkowe w telefonie</b> na czas pokazu. Gdy Wi-Fi ma słaby internet, telefon po cichu przełącza się na dane i gubi laptopa. Na Androidzie wyłącz też „Przełączaj na dane mobilne” / „Inteligentne przełączanie sieci”.</li>
    <li>Po zmianie sieci <b>zeskanuj kod jeszcze raz</b> — adres laptopa się zmienia (ten kod odświeża się sam).</li>
    <li><b>Hotspot z telefonu</b>: włącz hotspot, połącz z nim laptopa, zeskanuj nowy kod. Pilot nie potrzebuje internetu — tylko YouTube.</li>
    <li>Sieci „dla gości” często blokują urządzenia między sobą — użyj zwykłej sieci albo hotspotu.</li>
    <li>W pilocie włącz „Ekran nie gaśnie” — wygaszony telefon traci połączenie.</li>
    <li>Antywirus z własną zaporą (ESET, Norton, Avast, Bitdefender, Kaspersky) potrafi blokować telefon niezależnie od Windows — dodaj w nim wyjątek dla „Pokazy” albo na czas pokazu przełącz sieć na „zaufaną / domową”.</li>
    <li>Zapasowo zawsze działa klikacz do prezentacji / pilot Bluetooth.</li></ol>`;
  const after = b.querySelector('.qrwrap'); if (after) after.after(box, tips); else b.append(box, tips);
  netCheck().then(c => { if (box.isConnected) renderNetBox(box, c); });
}
new MutationObserver(() => { const b = $('#modalBox'); if (b && !$('#modal').hidden) decorateRemote(b); }).observe($('#modal'), { childList: true, subtree: true });
// raz po starcie: jeśli zapora zablokuje telefon w tej sieci — uprzedź (raz na sieć)
setTimeout(async () => {
  const c = await netCheck(); if (!c || !c.ok || !c.problem) return;
  const sig = (c.nets || []).map(n => n.name).join('|'), seen = LSG.get('netWarned', []);
  if (seen.includes(sig)) return; LSG.set('netWarned', [...seen, sig].slice(-20));
  toast('Zapora Windows może blokować pilota w telefonie w tej sieci. Otwórz „Pilot w telefonie” i kliknij „Napraw”.', 10000);
}, 9000);
/* Esc: jedno naciśnięcie kończy pokaz (pełny ekran „zjadał” pierwsze Esc) */
const FSX = { app: 0, lockT: 0 };
const exitFS48 = document.exitFullscreen.bind(document);
document.exitFullscreen = function (...a) { FSX.app = Date.now(); return exitFS48(...a); };
function escLock() { try { if (Show.on && !Lock.on && document.fullscreenElement && navigator.keyboard) navigator.keyboard.lock(['Escape']).catch(() => { }); } catch { } }
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) { escLock(); return; }
  // pełny ekran zamknięty klawiszem przeglądarki (Esc), a nie przez program — kończymy pokaz od razu
  if (Show.on && !TV.on && !Lock.on && Date.now() - FSX.app > 1500) { try { if (typeof MV !== 'undefined' && MV.on) mvStop(); } catch { } exitShow(); }
});
heartbeat(() => { if (Show.on && !Lock.on && document.fullscreenElement && Date.now() - FSX.lockT > 4000) { FSX.lockT = Date.now(); escLock(); } });

/* „Teraz gra” po wznowieniu / rozpoczęciu pokazu — od razu widać, jaki utwór gra */
const NPR = { until: 0 };
const startShow48 = startShow;
startShow = async function (...a) { const r = await startShow48.apply(this, a); NowPlay.last = ''; NPR.until = Date.now() + 25000; return r; };
heartbeat(() => {
  if (!NPR.until) return;
  if (Date.now() > NPR.until || !Show.on) { NPR.until = 0; return; }
  if (MRES.at != null) return;   // poczekaj, aż muzyka przewinie się na zapamiętane miejsce
  let playing = false;
  try {
    if (S.musicSource === 'youtube' && YTP.ready && YTP.player && YTP.player.getPlayerState() === 1) { const d = YTP.player.getVideoData() || {}; if (d.title) Music.title = d.title; playing = true; }
    else if ((S.musicSource === 'files' || S.musicSource === 'radio') && Music.audio && !Music.audio.paused) playing = true;
  } catch { }
  if (playing && Music.title) { NPR.until = 0; songChanged(); }
});


/* =========================================================
   Lokalne playlisty .m3u8 / .m3u (Winamp, VLC, foobar, własne programy):
   kolejność utworów i tytuły z pliku playlisty w folderze z muzyką (także w muzyce zapasowej)
   ========================================================= */
const normT = t => cleanTitle(String(t || '')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();
function parseM3U(text) {
  const out = []; let title = null, dur = null;
  for (let line of String(text).replace(/^\ufeff/, '').split(/\r?\n/)) {
    line = line.trim(); if (!line) continue;
    const m = line.match(/^#EXTINF:\s*(-?\d+(?:\.\d+)?)?[^,]*,(.*)$/i);
    if (m) { dur = m[1] ? +m[1] : null; title = m[2].trim(); continue; }
    if (line.startsWith('#')) continue;
    let p = line; try { if (/%[0-9a-f]{2}/i.test(p)) p = decodeURIComponent(p); } catch { }
    p = p.replace(/^file:\/\/\/?/i, '').replace(/\\/g, '/');
    out.push({ path: p, base: p.split('/').pop().toLowerCase(), title, dur }); title = null; dur = null;
  }
  return out;
}
async function applyPlaylist(list) {
  const nat = list.filter(f => f && f.native && f.fullPath); if (!nat.length || !window.__scanFolder) return null;
  const sep = nat[0].fullPath.includes('\\') ? '\\' : '/';
  const dirs = [...new Set(nat.map(f => f.fullPath.slice(0, f.fullPath.lastIndexOf(sep))))].sort((a, b) => a.length - b.length);
  let pls = []; try { pls = await window.__scanFolder(dirs[0], 'playlist'); } catch { }
  if (!pls.length) return null;
  const byBase = new Map(), byRel = new Map();
  for (const f of list) { byBase.set(f.name.toLowerCase(), f); byRel.set(String(f._path || f.name).toLowerCase(), f); }
  let best = null;
  for (const pl of pls.sort((a, b) => (a._path || a.name).split('/').length - (b._path || b.name).split('/').length)) {
    let text = ''; try { text = await (await fetch(nurl('file', pl.fullPath))).text(); } catch { continue; }
    const ents = parseM3U(text), plDir = String(pl._path || pl.name).replace(/[^/]*$/, '').toLowerCase();
    const hit = [];
    for (const e of ents) {
      const rel = (plDir + e.path.replace(/^\.\//, '')).toLowerCase();
      const f = byRel.get(rel) || byRel.get(e.path.toLowerCase()) || byBase.get(e.base);
      if (f && !hit.some(h => h.f === f)) hit.push({ f, title: e.title });
    }
    const mine = /^#POKAZY:/mi.test(text), mt = +pl.lastModified || 0;   // playlista z kreatora: wygrywa najnowsza
    if (!hit.length) continue;
    if (!best || (mine && (!best.mine || mt > best.mt)) || (!mine && !best.mine && hit.length > best.hit.length)) best = { pl, hit, mine, mt, only: mine && /^#POKAZY:.*tylko/mi.test(text) };
  }
  if (!best || (!best.mine && best.hit.length < Math.min(3, list.length))) return null;
  for (const h of best.hit) if (h.title) h.f.plTitle = h.title;
  const inPl = new Set(best.hit.map(h => h.f));
  const ordered = best.only ? best.hit.map(h => h.f) : [...best.hit.map(h => h.f), ...list.filter(f => !inPl.has(f))];   // „tylko te” — odznaczone w kreatorze nie grają
  if (Music.files === list || Music.files.length === list.length) {
    const cur = Music.started && Music.audio ? Music.files[Music.order[Music.idx]] : null;
    Music.files = ordered;
    if (cur) { Music.order = ordered.map((_, i) => i); Music.idx = Math.max(0, ordered.indexOf(cur)); }
    Music.playlist = { name: best.pl.name.replace(/\.m3u8?$/i, ''), n: best.hit.length };
    try { syncMusicUI(); } catch { }
  }
  return Music.playlist;
}
const setFiles49 = Music.setFiles.bind(Music);
Music.setFiles = function (files) {
  this.playlist = null; setFiles49(files);
  const list = this.files;
  this.plReady = applyPlaylist(list).then(p => { if (p) toast(`🎵 Playlista „${p.name}”: ${pl(p.n, 'utwór', 'utwory', 'utworów')} w kolejności z pliku playlisty.`, 4000); return p; }).catch(() => null);
  return this.plReady;
};
const playFile49 = Music.playFile;
Music.playFile = function (...a) {
  const r = playFile49.apply(this, a);
  const f = this.files[this.order[this.idx]];
  if (f && f.plTitle && this.title !== f.plTitle) { this.title = f.plTitle; songChanged(); }
  return r;
};
// tytuł z nazwy pliku: bez numeru utworu na początku („01 - Tytuł”)
const cleanTitle49 = cleanTitle;
cleanTitle = function (t) { return cleanTitle49(String(t || '').replace(/^\s*\d{1,3}\s*[-–.)]\s+/, '')); };
const syncMusicUI49 = syncMusicUI;
syncMusicUI = function (...a) {
  const r = syncMusicUI49.apply(this, a);
  const inf = $('#mFilesInfo'); if (inf && Music.files.length && Music.playlist) inf.textContent = `Wczytano: ${pl(Music.files.length, 'utwór', 'utwory', 'utworów')} · kolejność z playlisty „${Music.playlist.name}”.`;
  return r;
};
// muzyka zapasowa po YouTube: zacznij od tego samego utworu, jeśli jest w folderze
function findSameSong(title) {
  const t = normT(title); if (!t) return null;
  const words = new Set(t.split(' ').filter(w => w.length > 2));
  let best = null, bs = 0;
  for (const f of Music.files) {
    const n = normT(f.plTitle || f.name.replace(/\.[^.]+$/, ''));
    if (!n) continue;
    let sc = n === t ? 1 : (n.includes(t) || t.includes(n)) ? 0.9 : 0;
    if (!sc && words.size) { const w2 = n.split(' ').filter(w => w.length > 2); sc = w2.filter(w => words.has(w)).length / Math.max(words.size, w2.length); }
    if (sc > bs) { bs = sc; best = f; }
  }
  return bs >= 0.6 ? best : null;
}
const musicFallback49 = musicFallback;
musicFallback = async function (why) {
  let ytTitle = ''; try { ytTitle = (YTP.player && (YTP.player.getVideoData() || {}).title) || Music.title || ''; } catch { }
  let ytPos = 0; try { ytPos = YTP.player ? Math.floor(YTP.player.getCurrentTime() || 0) : 0; } catch { }
  const setF = Music.setFiles;
  // poczekaj na playlistę i ustaw ten sam utwór, zanim muzyka zapasowa ruszy
  Music.setFiles = function (files) { const p = setF.call(this, files); this._fbWait = p; return p; };
  const swr = Music.switchSource;
  Music.switchSource = async function (...a) {
    Music.switchSource = swr;
    try { await Music._fbWait; } catch { }
    const f = findSameSong(ytTitle);
    if (f) { Music.resumeFile = f.name; if (ytPos > 5) { MRES.at = ytPos; MRES.until = Date.now() + 30000; } }
    return swr.apply(this, a);
  };
  try { return await musicFallback49(why); } finally { Music.setFiles = setF; if (Music.switchSource !== swr) Music.switchSource = swr; }
};

/* =========================================================
   Muzyka do części dnia: np. Ślub — spokojna playlista, Wesele — taneczna, Oczepiny — inna.
   Pokaz sam przełącza muzykę (z płynnym wyciszeniem), gdy zdjęcia wchodzą w kolejną część.
   ========================================================= */
const PM = { base: null, curKey: '', label: undefined, busy: false, t: 0 };
const pmOf = label => (S.partMusic || {})[label] || null;
const pmOn = () => S.partMusic && Object.keys(S.partMusic).length > 0;
function pmDesc(m) { return !m ? 'jak w ustawieniach „Muzyka”' : m.src === 'files' ? `📁 ${baseName(m.dir)}` : m.src === 'youtube' ? '▶ playlista YouTube' : m.src === 'none' ? '🔇 bez muzyki' : '—'; }
function curPartLabel() {
  const s = slides[Show.idx]; if (!s) return PM.label;
  const t = (s.items && s.items[0] && s.items[0].t) || s.t; if (!t) return PM.label;
  const d = dayList[dayIndexOf(t)]; return d ? d.label : PM.label;
}
async function quietSetFiles(fs) { const t0 = toast; toast = () => { }; try { await Music.setFiles(fs); } finally { toast = t0; } }
async function pmApply(label) {
  const m = pmOf(label), want = m || PM.base; if (!want) return;
  const key = JSON.stringify(want); if (PM.curKey === key) return;
  PM.busy = true;
  try {
    if (want.src === 'files') {
      let fs = []; try { fs = await window.__scanFolder(want.dir, 'audio'); } catch { }
      if (!fs.length) { flash(`🎵 ${label}: w folderze „${baseName(want.dir)}” nie ma muzyki — gra dalej obecna`); PM.curKey = key; return; }
      if (Music.started && Music.on && !Music.suppressed) await Music.fade(0, 1200);
      await quietSetFiles(fs);
    } else if (Music.started && Music.on && !Music.suppressed) await Music.fade(0, 1200);
    if (want.src === 'youtube') { S.ytUrl = want.yt; YTP.cur = null; }
    S.musicSource = want.src;
    const r = [...$$('input[name=msrc]')].find(x => x.value === want.src); if (r) r.checked = true;
    try { syncMusicUI(); } catch { }
    FB.active = false; PM.curKey = key;
    await Music.switchSource();
    if (m) flash(`🎵 ${label}: ${pmDesc(m)}`);
  } finally { PM.busy = false; }
}
heartbeat(() => {
  if (!Show.on || !pmOn() || PM.busy || Date.now() - PM.t < 800) return;
  PM.t = Date.now();
  const label = curPartLabel(); if (label === PM.label) return;
  PM.label = label; pmApply(label);
});
const startShow49 = startShow;
startShow = async function (...a) {
  PM.base = { src: S.musicSource, yt: S.ytUrl, dir: S.musicSource === 'files' ? NF.musicFolder : undefined };
  PM.curKey = JSON.stringify(PM.base); PM.label = undefined;
  return startShow49.apply(this, a);
};
const exitShow49 = exitShow;
exitShow = function (...a) {
  const wasOn = Show.on, r = exitShow49.apply(this, a);
  if (wasOn && PM.base && pmOn() && PM.curKey !== JSON.stringify(PM.base)) {   // po pokazie wróć do zwykłych ustawień muzyki
    const b = PM.base; S.musicSource = b.src; if (b.yt != null) S.ytUrl = b.yt; saveS();
    const rr = [...$$('input[name=msrc]')].find(x => x.value === b.src); if (rr) rr.checked = true;
    if (b.src === 'files' && NF.musicFolder && window.__scanFolder) window.__scanFolder(NF.musicFolder, 'audio').then(quietSetFiles).catch(() => { });
    try { syncMusicUI(); } catch { }
    PM.curKey = JSON.stringify(b);
  }
  return r;
};
function openPartMusic(label) {
  const m = pmOf(label) || { src: '' };
  const b = openModal();
  b.innerHTML = `<h3>🎵 Muzyka w części „<span></span>”</h3>
    <p class="hint">Gdy pokaz dojdzie do zdjęć z tej części, muzyka płynnie się przełączy. Po części bez ustawionej muzyki wraca ta z panelu „Muzyka”.</p>
    <label class="chk"><input type="radio" name="pmS" value=""> <span>Jak w ustawieniach „Muzyka” (bez zmiany)</span></label>
    <label class="chk"><input type="radio" name="pmS" value="files"> <span>Folder z muzyką (MP3 / M4A; kolejność z playlisty .m3u8, jeśli jest)</span></label>
    <div class="row" style="padding-left:28px;gap:8px;flex-wrap:wrap" id="pmF"><button class="btn small" type="button" id="pmPick">📁 Wybierz folder</button><span class="hint" id="pmDir"></span><button class="btn small ghost" type="button" id="pmPl">🎼 Ułóż playlistę</button></div>
    <label class="chk"><input type="radio" name="pmS" value="youtube"> <span>Playlista YouTube (potrzebny internet)</span></label>
    <div style="padding-left:28px"><input type="url" id="pmYT" placeholder="https://www.youtube.com/playlist?list=…" style="width:100%"></div>
    <label class="chk"><input type="radio" name="pmS" value="none"> <span>Bez muzyki (np. przemówienia, filmy z dźwiękiem)</span></label>
    <div class="row" style="justify-content:flex-end"><button class="btn small ghost" data-close>Anuluj</button><button class="btn small primary" id="pmOk" type="button">Zapisz</button></div>`;
  b.querySelector('h3 span').textContent = label;
  let dir = m.src === 'files' ? m.dir : '';
  const upd = () => { b.querySelector('#pmDir').textContent = dir ? '„' + baseName(dir) + '”' : 'nie wybrano'; };
  b.querySelector(`input[name=pmS][value="${m.src || ''}"]`).checked = true;
  b.querySelector('#pmYT').value = m.src === 'youtube' ? m.yt : '';
  b.querySelector('#pmYT').addEventListener('input', () => { b.querySelector('input[name=pmS][value=youtube]').checked = true; });
  b.querySelector('#pmYT').addEventListener('keydown', e => e.stopPropagation());
  const pk = b.querySelector('#pmPick');
  if (!window.native) { pk.disabled = true; pk.title = 'Folder z dysku — w programie na komputerze'; }
  pk.onclick = async () => {
    const d = await NATIVE.pickFolder(); if (!d) return;
    let n = 0; try { n = (await window.__scanFolder(d, 'audio')).length; } catch { }
    if (!n) { toast('W tym folderze nie ma plików muzycznych.'); return; }
    dir = d; upd(); b.querySelector('input[name=pmS][value=files]').checked = true; toast(`${pl(n, 'utwór', 'utwory', 'utworów')} w „${baseName(d)}”.`);
  };
  const pp = b.querySelector('#pmPl'); if (!window.native) pp.disabled = true;
  pp.onclick = async () => { let d = dir; if (!d) { d = await NATIVE.pickFolder(); if (!d) return; } openPlaylistMaker(d, { part: label }); };
  upd();
  b.querySelector('#pmOk').onclick = () => {
    const v = (b.querySelector('input[name=pmS]:checked') || {}).value || '';
    const pmAll = { ...(S.partMusic || {}) };
    if (!v) delete pmAll[label];
    else if (v === 'files') { if (!dir) { toast('Wybierz folder z muzyką.'); return; } pmAll[label] = { src: 'files', dir }; }
    else if (v === 'youtube') { const y = b.querySelector('#pmYT').value.trim(); const pr = parseYT(y); if (!pr.list && !pr.v) { toast('Wklej link do playlisty albo filmu z YouTube.'); return; } pmAll[label] = { src: 'youtube', yt: y }; }
    else pmAll[label] = { src: 'none' };
    S.partMusic = pmAll; saveS(); closeModal(); renderParts();
    if (Show.on) { PM.label = undefined; }
    toast(`🎵 ${label}: ${pmDesc(pmAll[label])}`, 3000);
  };
}
const renderParts49 = renderParts;
renderParts = function (...a) {
  const r = renderParts49.apply(this, a);
  const rows = [...$$('#dayLabels .partrow')], parts = sortedParts();
  rows.forEach((row, i) => {
    const p = parts[i]; if (!p || row.querySelector('.pmbtn')) return;
    const label = (p.label || '').trim() || `Część ${i + 1}`, m = pmOf(label);
    const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'linkbtn pmbtn' + (m ? ' on' : '');
    bt.textContent = `🎵 Muzyka: ${pmDesc(m)}`; bt.onclick = () => openPartMusic(label);
    row.append(bt);
  });
  return r;
};
