
/* =========================================================
   1) „Rozpocznij pokaz”, gdy pokaz był już włączony: wznów czy od początku? Muzyka wraca w tym samym miejscu utworu.
   2) Muzyka zapasowa z folderu, gdy YouTube nie działa (słaby internet) — przełącza się sama.
   3) Pilot w telefonie: adres laptopa odświeżany po zmianie sieci, sprawdzanie i naprawa zapory Windows, podpowiedzi.
   ========================================================= */
const baseName = p => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;

/* ---------- 1. wznów czy od początku + pozycja muzyki ---------- */
function musicNow() {
  try {
    if (S.musicSource === 'youtube' && YTP.ready && YTP.player) { const yi = Music.ytInfo(); return { src: 'youtube', yt: yi && yi.i >= 0 ? yi.i : null, pos: Math.floor(YTP.player.getCurrentTime() || 0) }; }
    if (S.musicSource === 'files' && Music.audio) { const f = Music.files[Music.order[Music.idx]]; return { src: 'files', file: f ? f.name : null, pos: Math.floor(Music.audio.currentTime || 0) }; }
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
function openStartChoice(si, it) {
  const b = openModal();
  const n = slides.filter(s => s.items).length, k = slides.slice(0, si + 1).filter(s => s.items).length;
  const m = (LS.get('session', null) || {}).music;
  b.innerHTML = `<h3>▶ Rozpocznij pokaz</h3>
    <p>Ten pokaz był już włączony — zatrzymał się na zdjęciu z <b>${fmtHM(it.t)}</b> (${k} z ${n}).</p>
    <button class="choice def" data-c="resume" type="button"><b>▶ Wznów od ${fmtHM(it.t)}</b><span>${m && m.src === S.musicSource && S.musicSource !== 'none' ? 'Muzyka wróci w tym samym miejscu utworu.' : 'Dalej od tego samego miejsca.'}</span></button>
    <button class="choice" data-c="start" type="button"><b>⟲ Od początku</b><span>Pokaz od pierwszego slajdu${S.musicSource !== 'none' ? ', muzyka od pierwszego utworu' : ''}.</span></button>
    <div class="row" style="justify-content:flex-end;margin-top:6px"><button class="btn small ghost" data-close>Anuluj</button></div>`;
  b.querySelector('[data-c=resume]').onclick = () => { closeModal(); prepMusic(true); askStart(si); };
  b.querySelector('[data-c=start]').onclick = () => { closeModal(); prepMusic(false); askStart(0); };
  setTimeout(() => { const f = b.querySelector('.choice.def'); if (f) f.focus(); }, 30);
}
$('#startBtn').onclick = () => {
  const pos = LS.get('pos', null), it = pos && byKey.get(pos.key);
  const si = it && it.inShow ? slideIndexOfItem(it) : 0;
  if (si > 0) openStartChoice(si, it); else { prepMusic(false); askStart(0); }
};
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
