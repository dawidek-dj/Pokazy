
/* =========================================================
   Kreator playlisty: folder z Twoimi plikami MP3/M4A → ułóż kolejność, popraw tytuły,
   odznacz niepotrzebne → zapis jako .m3u8 w tym folderze (Pokazy grają w tej kolejności i z tymi tytułami)
   ========================================================= */
function id3Text(d) {
  const enc = d[0], body = d.subarray(1);
  let s = '';
  try { s = new TextDecoder(enc === 0 ? 'latin1' : enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : 'utf-8').decode(body); } catch { }
  return s.replace(/\0+$/, '').replace(/\0/g, ' / ').trim();
}
function parseID3(buf) {
  const b = new Uint8Array(buf);
  if (b.length < 10 || b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return null;
  const v = b[3]; if (v < 3) return null;
  const syn = (i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3], be = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const end = Math.min(b.length, 10 + syn(6)); let p = 10; const out = {};
  if (b[5] & 0x40) p += v === 4 ? syn(10) : be(10) + 4;
  while (p + 10 < end) {
    const id = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]); if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const fs = v === 4 ? syn(p + 4) : be(p + 4); if (!fs || p + 10 + fs > b.length) break;
    if (id === 'TIT2' || id === 'TPE1') out[id] = id3Text(b.subarray(p + 10, p + 10 + fs));
    p += 10 + fs;
  }
  return out;
}
async function trackInfo(f) {
  const r = { title: '', artist: '', dur: null };
  try {
    const res = await fetch(nurl('file', f.fullPath), { headers: { Range: 'bytes=0-262143' } });
    const t = parseID3(await res.arrayBuffer()); if (t) { r.title = t.TIT2 || ''; r.artist = t.TPE1 || ''; }
  } catch { }
  r.dur = await new Promise(res => {
    const a = new Audio(); a.preload = 'metadata';
    const done = d => { clearTimeout(tm); a.removeAttribute('src'); try { a.load(); } catch { } res(d); };
    const tm = setTimeout(() => done(null), 8000);
    a.onloadedmetadata = () => done(isFinite(a.duration) ? a.duration : null); a.onerror = () => done(null);
    a.src = fileURL(f);
  });
  return r;
}
const fmtPlLen = s => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return h ? `${h} h ${m} min` : `${m}:${String(x).padStart(2, '0')}`; };
function showSeconds() { let t = 0; for (const s of slides) { try { if (s.type !== 'end') t += slideDuration(s) / 1000; } catch { } } return t; }

async function openPlaylistMaker(dirArg, opt = {}) {
  if (!window.native) { toast('Kreator playlisty działa w programie na komputerze.'); return; }
  let dir = dirArg || (S.musicSource === 'files' && NF.musicFolder) || S.fbMusic || NF.musicFolder || '';
  if (!dir) { dir = await NATIVE.pickFolder(); if (!dir) return; }
  const b = openModal(); b.classList.add('wide');
  b.innerHTML = `<h3>🎼 Ułóż playlistę</h3><p class="hint">Wczytuję muzykę z folderu „<b></b>”…</p>`;
  b.querySelector('b').textContent = baseName(dir);
  let files = []; try { files = await window.__scanFolder(dir, 'audio'); } catch { }
  if (!files.length) { b.innerHTML = '<h3>🎼 Ułóż playlistę</h3><p>W tym folderze nie ma plików muzycznych (MP3, M4A, WAV, FLAC, OGG).</p><div class="row" style="justify-content:flex-end"><button class="btn small" id="plOther" type="button">Wybierz inny folder</button><button class="btn small ghost" data-close>Zamknij</button></div>'; b.querySelector('#plOther').onclick = async () => { const d = await NATIVE.pickFolder(); if (d) openPlaylistMaker(d, opt); }; return; }
  // istniejąca playlista w folderze → jej kolejność, tytuły i zaznaczenie
  let plName = 'Pokaz', fromPl = null;
  try {
    const pls = await window.__scanFolder(dir, 'playlist');
    let top = null, topTxt = '', topScore = -Infinity;
    for (const p of pls) { let t = ''; try { t = await (await fetch(nurl('file', p.fullPath))).text(); } catch { continue; } const sc = (/^#POKAZY:/mi.test(t) ? 1e15 : 0) - (p._path || p.name).split('/').length * 1e13 + (+p.lastModified || 0); if (sc > topScore) { top = p; topTxt = t; topScore = sc; } }
    if (top) { fromPl = parseM3U(topTxt); plName = top.name.replace(/\.m3u8?$/i, ''); fromPl.dir = String(top._path || top.name).replace(/[^/]*$/, '').toLowerCase(); }
  } catch { }
  const rows = files.sort((a, c) => (a._path || a.name).localeCompare(c._path || c.name, 'pl', { numeric: true })).map(f => ({ f, on: !fromPl, title: '', artist: '', dur: null, edited: false, plIdx: 1e9 }));
  if (fromPl) {
    const byRel = new Map(rows.map(r => [String(r.f._path || r.f.name).toLowerCase(), r])), byBase = new Map(rows.map(r => [r.f.name.toLowerCase(), r]));
    fromPl.forEach((e, i) => { const r = byRel.get((fromPl.dir + e.path.replace(/^\.\//, '')).toLowerCase()) || byRel.get(e.path.toLowerCase()) || byBase.get(e.base); if (r && r.plIdx === 1e9) { r.on = true; r.plIdx = i; if (e.title) { r.title = e.title; r.edited = true; } if (e.dur > 0) r.dur = e.dur; } });
    rows.sort((a, c) => a.plIdx - c.plIdx);
    if (!rows.some(r => r.on)) rows.forEach(r => { r.on = true; });
  }
  const showS = (typeof Fit !== "undefined" && Fit.total) || showSeconds();
  b.innerHTML = `<h3>🎼 Ułóż playlistę — „<span id="plDirN"></span>”</h3>
    <p class="hint">Przeciągnij utwory (≡) albo użyj strzałek ▲▼, odznacz niepotrzebne, popraw tytuły — tak będą widoczne w „Teraz gra” i na pilocie. Zapisuję plik playlisty <b>.m3u8</b> w tym folderze; Pokazy grają z niego w tej kolejności (VLC, Winamp i inne odtwarzacze też go otworzą).</p>
    <div class="row" style="flex-wrap:wrap;gap:6px;align-items:center">
      <span class="hint">Ułóż:</span>
      <button class="btn small ghost" data-s="file" type="button">wg nazwy pliku</button>
      <button class="btn small ghost" data-s="title" type="button">wg tytułu</button>
      <button class="btn small ghost" data-s="artist" type="button">wg wykonawcy</button>
      <button class="btn small ghost" data-s="dur" type="button">od najkrótszych</button>
      <button class="btn small ghost" data-s="rand" type="button">🔀 losowo</button>
      <span style="flex:1"></span>
      <button class="btn small ghost" data-s="all" type="button">Zaznacz wszystkie</button>
      <button class="btn small ghost" data-s="none" type="button">Odznacz</button>
    </div>
    <div class="plmk" id="plL"></div>
    <p class="plsum" id="plSum"></p>
    <div class="row" style="flex-wrap:wrap;gap:8px;align-items:center">
      <label class="field" style="flex:1;min-width:200px"><span>Nazwa playlisty</span><input type="text" id="plName" maxlength="60"></label>
      <label class="chk"><input type="checkbox" id="plUse" checked> <span>Graj ją w pokazie (Muzyka → Pliki)</span></label>
    </div>
    <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:6px"><button class="btn small ghost" id="plOther" type="button">📁 Inny folder…</button><span class="row" style="gap:6px"><button class="btn small ghost" data-close>Anuluj</button><button class="btn small primary" id="plSave" type="button">💾 Zapisz playlistę</button></span></div>`;
  b.querySelector('#plDirN').textContent = baseName(dir);
  const nm = b.querySelector('#plName'); nm.value = plName; nm.addEventListener('keydown', e => e.stopPropagation());
  const L = b.querySelector('#plL'), sum = b.querySelector('#plSum');
  const label = r => r.title || (r.artist ? `${r.artist} – ${r.f.name.replace(/\.[^.]+$/, '')}` : cleanTitle(r.f.name.replace(/\.[^.]+$/, '')));
  const updSum = () => {
    const on = rows.filter(r => r.on), tot = on.reduce((s, r) => s + (r.dur || 0), 0), unk = on.filter(r => !r.dur).length;
    sum.innerHTML = '';
    const t = document.createElement('span');
    t.textContent = `W playliście: ${pl(on.length, 'utwór', 'utwory', 'utworów')} · ${fmtPlLen(tot)}${unk ? ` (+${unk} bez znanej długości)` : ''}`;
    sum.append(t);
    if (showS > 60 && tot > 0) {
      const x = document.createElement('span'); x.className = tot >= showS ? 'plok' : 'plwarn';
      x.textContent = tot >= showS ? ` · pokaz trwa ok. ${fmtPlLen(showS)} — muzyki wystarczy ✓` : ` · pokaz trwa ok. ${fmtPlLen(showS)} — muzyka skończy się wcześniej i zagra od początku (brakuje ${fmtPlLen(showS - tot)})`;
      sum.append(x);
    }
  };
  let drag = null;
  const draw = () => {
    L.innerHTML = '';
    rows.forEach((r, i) => {
      const d = document.createElement('div'); d.className = 'plrow' + (r.on ? '' : ' off'); d.draggable = true; d.dataset.i = i;
      d.innerHTML = `<span class="grip" title="Przeciągnij">≡</span><input type="checkbox"><span class="n"></span><input type="text" class="tt"><small class="fn"></small><span class="du"></span><span class="mv"><button type="button" data-m="-1" title="Wyżej">▲</button><button type="button" data-m="1" title="Niżej">▼</button></span>`;
      const cb = d.querySelector('input[type=checkbox]'), tt = d.querySelector('.tt');
      cb.checked = r.on; cb.onchange = () => { r.on = cb.checked; d.classList.toggle('off', !r.on); num(); updSum(); };
      tt.value = label(r); tt.placeholder = r.f.name;
      tt.addEventListener('keydown', e => e.stopPropagation());
      tt.oninput = () => { r.title = tt.value.trim(); r.edited = true; };
      d.querySelector('.fn').textContent = r.f._path || r.f.name;
      d.querySelector('.du').textContent = r.dur ? fmtPlLen(r.dur) : '…';
      d.querySelector('.mv').onclick = e => { const m = +(e.target.closest('button') || {}).dataset?.m; if (!m) return; const j = i + m; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]]; draw(); const nb = L.children[j]; if (nb) nb.querySelector(`[data-m="${m}"]`).focus(); };
      d.ondragstart = e => { if (e.target.closest('input')) { e.preventDefault(); return; } drag = i; d.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
      d.ondragend = () => { drag = null; L.querySelectorAll('.over').forEach(x => x.classList.remove('over')); d.classList.remove('drag'); };
      d.ondragover = e => { if (drag == null) return; e.preventDefault(); L.querySelectorAll('.over').forEach(x => x.classList.remove('over')); d.classList.add('over'); };
      d.ondrop = e => { e.preventDefault(); if (drag == null || drag === i) return; const [x] = rows.splice(drag, 1); rows.splice(i, 0, x); drag = null; draw(); };
      L.append(d);
    });
    num(); updSum();
  };
  const num = () => { let k = 0; [...L.children].forEach((d, i) => { d.querySelector('.n').textContent = rows[i].on ? ++k + '.' : '–'; }); };
  b.querySelector('.row').onclick = e => {
    const s = e.target.closest('[data-s]'); if (!s) return;
    const k = s.dataset.s, cmp = (a, c) => String(a).localeCompare(String(c), 'pl', { numeric: true, sensitivity: 'base' });
    if (k === 'file') rows.sort((a, c) => cmp(a.f._path || a.f.name, c.f._path || c.f.name));
    else if (k === 'title') rows.sort((a, c) => cmp(label(a), label(c)));
    else if (k === 'artist') rows.sort((a, c) => cmp(a.artist || '~', c.artist || '~') || cmp(label(a), label(c)));
    else if (k === 'dur') rows.sort((a, c) => (a.dur || 1e9) - (c.dur || 1e9));
    else if (k === 'rand') for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
    else if (k === 'all') rows.forEach(r => { r.on = true; });
    else if (k === 'none') rows.forEach(r => { r.on = false; });
    draw();
  };
  b.querySelector('#plOther').onclick = async () => { const d = await NATIVE.pickFolder(); if (d) openPlaylistMaker(d, opt); };
  if (opt.part) { const u = b.querySelector('#plUse'); u.checked = false; u.closest('label').querySelector('span').textContent = `Graj ją w części „${opt.part}”`; u.checked = true; u.dataset.part = '1'; }
  b.querySelector('#plSave').onclick = async () => {
    const on = rows.filter(r => r.on); if (!on.length) { toast('Zaznacz przynajmniej jeden utwór.'); return; }
    const name = nm.value.trim() || 'Pokaz';
    const text = `#EXTM3U\n#PLAYLIST:${name}\n#POKAZY:tylko te utwory, w tej kolejności\n` + on.map(r => `#EXTINF:${r.dur ? Math.round(r.dur) : -1},${label(r).replace(/[\r\n]+/g, ' ')}\n${r.f._path || r.f.name}`).join('\n') + '\n';
    const btn = b.querySelector('#plSave'); btn.disabled = true;
    let res; try { res = await (await fetch(`/native/savepl?t=${NATIVE.token}`, { method: 'POST', body: JSON.stringify({ dir, name, text }) })).json(); } catch (e) { res = { ok: false, err: e.message }; }
    btn.disabled = false;
    if (!res.ok) { toast('Nie udało się zapisać: ' + (res.err || 'błąd')); return; }
    if (b.querySelector('#plUse').checked && opt.part) { S.partMusic = { ...(S.partMusic || {}), [opt.part]: { src: 'files', dir } }; saveS(); renderParts(); if (Show.on) PM.label = undefined; }
    else if (b.querySelector('#plUse').checked) {
      NF.musicFolder = dir; LS.set('musicFolder', dir);
      const r = [...$$('input[name=msrc]')].find(x => x.value === 'files'); if (r && S.musicSource !== 'files') { r.checked = true; r.onchange(); }
      S.shuffle = false; saveS();
      await quietSetFiles(await window.__scanFolder(dir, 'audio'));
      try { syncMusicUI(); } catch { }
    }
    closeModal();
    toast(`💾 Zapisano „${name}.m3u8” — ${pl(on.length, 'utwór', 'utwory', 'utworów')}${b.querySelector('#plUse').checked ? (opt.part ? `, gra w części „${opt.part}”` : ', gra w pokazie') : ''}.`, 5000);
  };
  draw();
  // tytuły (z tagów MP3) i długości — w tle
  let i = 0;
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (i < rows.length) {
      const r = rows[i++];
      const t = await trackInfo(r.f);
      if (!r.edited) { if (t.title) r.title = t.artist ? `${t.artist} – ${t.title}` : t.title; }
      r.artist = t.artist || r.artist; if (t.dur) r.dur = t.dur;
      const d = [...L.children].find(x => rows[+x.dataset.i] === r);
      if (d) { const tt = d.querySelector('.tt'); if (document.activeElement !== tt) tt.value = label(r); d.querySelector('.du').textContent = r.dur ? fmtPlLen(r.dur) : '—'; }
      updSum();
    }
  }));
}
// przyciski: panel „Muzyka” (pliki i muzyka zapasowa) + okno muzyki części
(() => {
  const mf = $('#mFiles .row'); if (mf) { const x = document.createElement('button'); x.className = 'btn small'; x.type = 'button'; x.id = 'plMake'; x.textContent = '🎼 Ułóż playlistę'; x.onclick = () => openPlaylistMaker(NF.musicFolder || ''); mf.append(x); }
  const fb = $('#fbBox .row'); if (fb) { const x = document.createElement('button'); x.className = 'btn small ghost'; x.type = 'button'; x.textContent = '🎼 Ułóż playlistę'; x.onclick = () => openPlaylistMaker(S.fbMusic || NF.musicFolder || ''); fb.append(x); }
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
