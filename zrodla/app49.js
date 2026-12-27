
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

/* =========================================================
   Składanki: jeden długi plik MP3 / MP4 z wieloma utworami.
   Tytuł bieżącego utworu z rozdziałów w pliku albo z listy z czasami (plik .tracklist.txt / .cue / .txt obok,
   albo lista wklejona w programie — także dla filmu z YouTube). „Następny utwór” przeskakuje w obrębie składanki.
   ========================================================= */
const MIX = { ch: new Map(), pend: new Map(), key: '', pref: 0 };
const mixTs = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
function mixParse(text) {
  const out = [], sec = v => { const p = v.split(':').map(Number); return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; };
  for (let line of String(text || '').split(/\r?\n/)) {
    line = line.trim(); if (!line) continue;
    const m = line.match(/(?<![\d:])[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2})(?![\d:])[\])]?/); if (!m) continue;
    const title = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)).trim()
      .replace(/^(?:\d{1,3}\s*[.)]\s+)/, '').replace(/^[\-–—|:.,]+\s*/, '').replace(/\s*[\-–—|:,]+$/, '').replace(/\s{2,}/g, ' ').trim();
    out.push({ t: sec(m[1]), title });
  }
  if (out.length < 2) return [];
  out.sort((a, c) => a.t - c.t);
  return out.map((c, i) => ({ t: c.t, title: c.title || `Utwór ${i + 1}` }));
}
const mixText = ch => ch.map(c => `${mixTs(c.t)} ${c.title}`).join('\n');
function mixLoad(f, fresh) {
  if (!f || !f.native || !f.fullPath || !window.native) return Promise.resolve(null);
  if (!fresh && MIX.ch.has(f.fullPath)) return Promise.resolve(MIX.ch.get(f.fullPath));
  if (!fresh && MIX.pend.has(f.fullPath)) return MIX.pend.get(f.fullPath);
  const pr = fetch(nurl('chapters', f.fullPath)).then(r => r.json()).catch(() => ({ chapters: [] }))
    .then(r => { const v = { chapters: (r && r.chapters) || [], src: r && r.src || '', file: r && r.file }; MIX.ch.set(f.fullPath, v); MIX.pend.delete(f.fullPath); return v; });
  MIX.pend.set(f.fullPath, pr); return pr;
}
function mixState() {
  try {
    if (S.musicSource === 'files' && Music.audio && Music.audio.src) {
      const f = Music.files[Music.order[Music.idx]]; if (!f || !f.fullPath) return null;
      const r = MIX.ch.get(f.fullPath), key = 'f:' + f.fullPath;
      const ch = r && r.chapters.length >= 2 ? r.chapters : mixLearned(key); if (!ch) return null;
      return { ch, t: Music.audio.currentTime || 0, key, seek: x => { Music.audio.currentTime = x; } };
    }
    if (S.musicSource === 'youtube' && YTP.ready && YTP.player && YTP.player.getVideoData) {
      const d = YTP.player.getVideoData() || {}; if (!d.video_id) return null;
      const txt = (S.ytTracks || {})[d.video_id], key = 'y:' + d.video_id;
      let ch = txt ? mixParse(txt) : []; if (ch.length < 2) ch = mixLearned(key); if (!ch) return null;
      return { ch, t: YTP.player.getCurrentTime() || 0, key, seek: x => YTP.player.seekTo(x, true) };
    }
  } catch { }
  return null;
}
// tytuł zmienia się kilka sekund po czasie z listy (utwory w składankach często zaczynają się odrobinę później)
const mixDelay = () => S.mixDelay == null ? 5 : Math.max(0, Math.min(30, +S.mixDelay || 0));
function mixIdx(ch, t, key) {
  const d = mixDelay(); let i = -1;
  for (let k = 0; k < ch.length; k++) if (ch[k].t + (k && !ch.learned ? d : 0) <= t + 0.3) i = k;
  const j = MIX.jump; if (j && j.key === key && t < j.until && t >= ch[j.i].t - 1) i = Math.max(i, j.i);   // po „następny” — od razu nowy tytuł
  return i;
}
// „Teraz gra” zawsze z bieżącego utworu składanki
const songChanged50 = songChanged;
songChanged = function (...a) { const st = mixState(), i = st ? mixIdx(st.ch, st.t, st.key) : -1; if (i >= 0) Music.title = st.ch[i].title; return songChanged50.apply(this, a); };
heartbeat(() => {
  const st = mixState(); if (!st) { MIX.key = ''; return; }
  const i = mixIdx(st.ch, st.t, st.key), k = st.key + '#' + i; if (k === MIX.key) return;
  MIX.key = k; if (i < 0) return;
  if (Music.title !== st.ch[i].title) { Music.title = st.ch[i].title; songChanged(); try { updHud(); Remote.push(); } catch { } }
});
const playFile50 = Music.playFile;
Music.playFile = function (...a) {
  const f = this.files[this.order[this.idx]];
  if (f && !MIX.ch.has(f.fullPath)) mixLoad(f).then(() => { MIX.key = ''; });
  const nx = this.order.length > 1 && this.files[this.order[(this.idx + 1) % this.order.length]]; if (nx) mixLoad(nx);
  return playFile50.apply(this, a);
};
const mNext50 = Music.next, mPrev50 = Music.prev;
Music.next = function (...a) {
  const st = mixState();
  if (st) { const i = mixIdx(st.ch, st.t, st.key); if (i < st.ch.length - 1 && (!st.ch.learned || i >= 0)) { const n = i + 1; st.seek(st.ch[n].t + 0.05); MIX.jump = { key: st.key, i: n, until: st.ch[n].t + mixDelay() + 2 }; MIX.key = ''; return; } }
  return mNext50.apply(this, a);
};
Music.prev = function (...a) {
  const st = mixState();
  if (st) { const i = mixIdx(st.ch, st.t, st.key); if (i >= 0) { const go = n => { st.seek(st.ch[n].t + 0.05); MIX.jump = { key: st.key, i: n, until: st.ch[n].t + mixDelay() + 2 }; MIX.key = ''; }; if (st.t - st.ch[i].t > mixDelay() + 5) { go(i); return; } if (i > 0) { go(i - 1); return; } } }
  return mPrev50.apply(this, a);
};
// po wczytaniu folderu: w tle sprawdź, które pliki są składankami
async function mixScanAll() {
  const my = ++MIX.pref, fs = Music.files.filter(f => f.native).slice(0, 400);
  for (const f of fs) { if (my !== MIX.pref) return; await mixLoad(f); }
  mixInfo();
}
function mixInfo() {
  const inf = $('#mFilesInfo'); if (!inf || S.musicSource !== 'files') return;
  inf.querySelector('.mixinf')?.remove();
  const mx = Music.files.map(f => MIX.ch.get(f.fullPath)).filter(r => r && r.chapters.length >= 2); if (!mx.length) return;
  const sp = document.createElement('span'); sp.className = 'mixinf';
  sp.textContent = ` 📀 ${mx.length === 1 ? 'Składanka' : pl(mx.length, 'składanka', 'składanki', 'składanek')}: ${pl(mx.reduce((s, r) => s + r.chapters.length, 0), 'utwór', 'utwory', 'utworów')} — tytuły widać w „Teraz gra”.`;
  inf.append(sp);
}
const setFiles50 = Music.setFiles;
Music.setFiles = function (...a) { const r = setFiles50.apply(this, a); Promise.resolve(r).then(() => mixScanAll()).catch(() => { }); return r; };
const syncMusicUI50 = syncMusicUI;
syncMusicUI = function (...a) { const r = syncMusicUI50.apply(this, a); try { mixInfo(); } catch { } return r; };

// okno: lista utworów składanki — sprawdź, wklej z opisu, zaznaczaj czasy podczas słuchania
async function openMixEditor(prefPath) {
  const b = openModal(); b.classList.add('wide');
  const files = Music.files.filter(f => f.native && f.fullPath);
  let ytv = null; try { if (S.musicSource === 'youtube' && YTP.ready && YTP.player) { const d = YTP.player.getVideoData() || {}; if (d.video_id) ytv = { id: d.video_id, title: d.title || d.video_id }; } } catch { }
  if (!files.length && !ytv) { b.innerHTML = '<h3>📀 Utwory w składance</h3><p>Najpierw wybierz folder z muzyką (Muzyka → Pliki) albo włącz film z YouTube w pokazie.</p><div class="row" style="justify-content:flex-end"><button class="btn small ghost" data-close>Zamknij</button></div>'; return; }
  b.innerHTML = `<h3>📀 Utwory w składance</h3>
    <p class="hint">Gdy jeden plik zawiera wiele utworów, „Teraz gra” i pilot pokazują tytuł bieżącego, a „następny utwór” przeskakuje w obrębie pliku. Program czyta rozdziały zapisane w pliku (MP3, MP4, M4A) i listy z czasami zapisane obok (<b>.cue</b>, <b>.txt</b>). Jeśli ich nie ma, wklej listę, np. z opisu składanki — jedna linia na utwór: <b>0:00 Wykonawca – Tytuł</b>.</p>
    <label class="field"><span>Plik</span><select id="mxT"></select></label>
    <p class="hint" id="mxSt"></p>
    <audio id="mxA" controls preload="metadata" style="width:100%;margin:4px 0 8px"></audio>
    <div class="mxgrid">
      <label class="field"><span>Lista utworów (czas i tytuł)</span><textarea id="mxTx" rows="12" spellcheck="false" placeholder="0:00 Wykonawca – Pierwszy utwór&#10;3:42 Wykonawca – Drugi utwór&#10;7:15 …"></textarea></label>
      <div><div class="hint" style="margin-bottom:4px">Rozpoznane — kliknij, żeby posłuchać od tego miejsca:</div><ol class="mxprev" id="mxPv"></ol></div>
    </div>
    <div class="row" style="flex-wrap:wrap;gap:6px;justify-content:space-between">
      <span class="row" style="gap:6px"><button class="btn small" type="button" id="mxNow" title="Dopisuje linię z miejscem, w którym teraz jest odtwarzanie (Ctrl+Enter)">⏱ Nowy utwór od teraz</button><button class="btn small ghost" type="button" id="mxClr">Usuń listę</button></span>
      <span class="row" style="gap:6px"><button class="btn small ghost" data-close>Anuluj</button><button class="btn small primary" type="button" id="mxSave">💾 Zapisz</button></span>
    </div>`;
  const sel = b.querySelector('#mxT'), tx = b.querySelector('#mxTx'), pv = b.querySelector('#mxPv'), stEl = b.querySelector('#mxSt'), au = b.querySelector('#mxA');
  tx.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); b.querySelector('#mxNow').click(); } });
  for (const [i, f] of files.entries()) { const o = document.createElement('option'); o.value = 'f' + i; o.textContent = f._path || f.name; sel.append(o); }
  if (ytv) { const o = document.createElement('option'); o.value = 'y:' + ytv.id; o.textContent = '▶ YouTube (teraz gra): ' + ytv.title; sel.append(o); }
  for (const [id, m] of Object.entries(S.ytMeta || {})) { if (ytv && id === ytv.id || !(S.ytTracks || {})[id]) continue; const o = document.createElement('option'); o.value = 'y:' + id; o.textContent = `▶ YouTube: ${m.title || id}${m.src === 'auto' ? ' (z opisu)' : ''}`; sel.append(o); }
  const cur = Music.files[Music.order[Music.idx]];
  const pick = prefPath ? files.findIndex(f => f.fullPath === prefPath) : S.musicSource === 'youtube' && ytv ? -2 : files.indexOf(cur);
  sel.value = pick === -2 ? 'y:' + ytv.id : files.length ? 'f' + Math.max(0, pick) : (sel.options[0] || {}).value;
  // bez wskazania: wybierz najdłuższy plik z listą albo bieżący
  let T = null;
  const timeNow = () => T && T.y ? (() => { try { return (YTP.player.getVideoData() || {}).video_id === T.y ? YTP.player.getCurrentTime() || 0 : 0; } catch { return 0; } })() : au.currentTime || 0;
  const draw = () => {
    const ch = mixParse(tx.value); pv.innerHTML = '';
    for (const c of ch) { const li = document.createElement('li'); li.innerHTML = '<b></b> <span></span>'; li.querySelector('b').textContent = mixTs(c.t); li.querySelector('span').textContent = c.title; li.onclick = () => { if (T && T.y) { try { YTP.player.seekTo(c.t, true); } catch { } } else { au.currentTime = c.t; au.play().catch(() => { }); } }; pv.append(li); }
    if (!ch.length) pv.innerHTML = `<li class="none">${tx.value.trim() ? 'Potrzebne są przynajmniej 2 linie z czasem, np. 0:00 i 3:42.' : '—'}</li>`;
  };
  tx.oninput = draw;
  const load = async () => {
    au.pause();
    if (sel.value.startsWith('y:')) {
      const id = sel.value.slice(2), mt = (S.ytMeta || {})[id] || {};
      T = { y: id }; au.hidden = true; au.removeAttribute('src');
      const lr = mixLearned('y:' + id);
      tx.value = (S.ytTracks || {})[id] || (lr ? mixText(lr) + '\n' : '');
      stEl.textContent = tx.value ? (mt.src === 'auto' ? '✓ Spis pobrany automatycznie z opisu filmu. Możesz go poprawić.' : 'Lista zapisana w programie dla tego filmu.') : 'Dla filmów z YouTube wklej listę z opisu (rozwiń opis pod filmem i skopiuj linie z czasami). Czas „⏱” bierze z odtwarzanego filmu.';
    } else {
      const f = files[+sel.value.slice(1)]; T = { f }; au.hidden = false; au.src = fileURL(f);
      stEl.textContent = 'Sprawdzam…';
      const r = await mixLoad(f, true);
      const lr = mixLearned('f:' + f.fullPath);
      tx.value = r && r.chapters.length ? mixText(r.chapters) : lr ? mixText(lr) : '';
      stEl.textContent = (!r || !r.chapters.length) && lr ? `🔍 ${pl(lr.length, 'utwór rozpoznany', 'utwory rozpoznane', 'utworów rozpoznanych')} automatycznie podczas odtwarzania — zapisz, żeby zachować jako listę.` : !r || !r.chapters.length ? 'Brak listy utworów — to zwykły pojedynczy utwór albo składanka bez rozdziałów. Wklej listę albo zaznaczaj czasy przyciskiem ⏱ podczas słuchania.'
        : r.src === 'rozdziały w pliku' ? `✓ ${pl(r.chapters.length, 'utwór', 'utwory', 'utworów')} z rozdziałów zapisanych w pliku. Poprawki zapiszę obok jako „.tracklist.txt”.`
        : `✓ ${pl(r.chapters.length, 'utwór', 'utwory', 'utworów')} z pliku „${r.file}”.`;
    }
    draw();
  };
  sel.onchange = load;
  b.querySelector('#mxNow').onclick = () => {
    const t = timeNow(), line = `${mixTs(t)} `;
    const v = tx.value.replace(/\s+$/, ''); tx.value = (v ? v + '\n' : '') + line; tx.focus(); tx.selectionStart = tx.selectionEnd = tx.value.length; draw();
  };
  b.querySelector('#mxClr').onclick = () => { tx.value = ''; draw(); };
  b.querySelector('#mxSave').onclick = async () => {
    const ch = mixParse(tx.value), text = ch.length ? mixText(ch) + '\n' : '';
    if (tx.value.trim() && !ch.length) { toast('Lista potrzebuje przynajmniej 2 linii z czasem.'); return; }
    if (T.y) { const all = { ...(S.ytTracks || {}) }; if (text) all[T.y] = text; else delete all[T.y]; S.ytTracks = all; S.ytMeta = { ...(S.ytMeta || {}), [T.y]: { ...((S.ytMeta || {})[T.y] || {}), src: text ? 'manual' : 'off', title: (S.ytMeta || {})[T.y]?.title || ytv?.title || T.y } }; saveS(); }
    else {
      let r; try { r = await (await fetch(`/native/savetracks?t=${NATIVE.token}`, { method: 'POST', body: JSON.stringify({ path: T.f.fullPath, text }) })).json(); } catch (e) { r = { ok: false, err: e.message }; }
      if (!r.ok) { toast('Nie udało się zapisać: ' + (r.err || 'błąd')); return; }
      await mixLoad(T.f, true);
    }
    au.pause(); MIX.key = ''; closeModal(); mixInfo();
    toast(text ? `📀 Zapisano listę: ${pl(ch.length, 'utwór', 'utwory', 'utworów')}.` : 'Usunięto listę utworów.', 3500);
  };
  await load();
}
(() => {
  const mf = $('#mFiles .row'); if (mf) { const x = document.createElement('button'); x.className = 'btn small ghost'; x.type = 'button'; x.id = 'mixEd'; x.textContent = '📀 Utwory w składance'; x.onclick = () => openMixEditor(); mf.append(x); }
  const yt = $('#ytTest'); if (yt) { const x = document.createElement('button'); x.className = 'btn small ghost'; x.type = 'button'; x.textContent = '📀 Utwory w składance'; x.title = 'Gdy film z YouTube to składanka wielu utworów — wklej listę z opisu'; x.onclick = () => openMixEditor(); yt.parentNode.append(x); }
})();
// zabierany projekt (pendrive, iPad): lista utworów składanek obok plików — działa też bez rozdziałów w pliku
async function packMixLists(root, files) {
  for (const f of files) {
    if (!/^Muzyka( zapasowa)?\//.test(f.rel) || !/\.(mp3|m4a|aac|wav|flac|ogg|opus|mp4|m4v|webm)$/i.test(f.rel)) continue;
    const c = await mixLoad({ native: true, fullPath: f.path }); if (!c || c.chapters.length < 2) continue;
    const rel = f.rel.split('/'), nm = rel.pop().replace(/\.[^.]+$/, '') + '.tracklist.txt';
    await fetch(`/native/packasset?t=${NATIVE.token}&dir=${b64u(root + '/' + rel.join('/'))}&name=${encodeURIComponent(nm)}`, { method: 'POST', body: '\ufeff' + mixText(c.chapters) + '\n' }).catch(() => { });
  }
}

/* =========================================================
   Spisy utworów składanek z YouTube — automatycznie z opisów filmów (oficjalne API YouTube, klucz użytkownika).
   Pobierany jest tylko tekst opisu. Film uznany za składankę, gdy opis ma listę z czasami (min. 3 pozycje,
   od początku filmu, film ≥ 8 min, średnio ≥ 1 min na utwór). Zwykłe utwory z playlisty zostają bez zmian.
   Spisy wpisane / poprawione ręcznie mają pierwszeństwo; „Usuń listę” wyłącza automat dla tego filmu.
   ========================================================= */
const YTA = { busy: false, tried: new Set(), last: 0 };
const ytKey = () => String(LSG.get('ytApiKey', '') || '').trim();
const isoDur = s => { const m = String(s || '').match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
function ytMixFrom(desc, dur) {
  let ch = mixParse(desc); if (dur) ch = ch.filter(c => c.t < dur);
  if (ch.length < 3 || ch[0].t > 15 || (dur && dur < 480)) return null;
  const span = (dur || ch[ch.length - 1].t) - ch[0].t; if (span / ch.length < 60) return null;
  return ch;
}
async function ytApi(ep, params) {
  const u = new URL('https://www.googleapis.com/youtube/v3/' + ep);
  for (const [k, v] of Object.entries({ ...params, key: ytKey() })) u.searchParams.set(k, v);
  const r = await fetch(u.toString()); let j = {}; try { j = await r.json(); } catch { }
  if (!r.ok || j.error) {
    const why = ((j.error && j.error.errors && j.error.errors[0]) || {}).reason || (j.error && j.error.status) || r.status;
    const msg = /keyInvalid|API_KEY_INVALID|badRequest/.test(JSON.stringify(j.error || '')) && /key/i.test(JSON.stringify(j.error || '')) ? 'Klucz API jest nieprawidłowy — skopiuj go jeszcze raz.'
      : /accessNotConfigured|SERVICE_DISABLED/.test(JSON.stringify(j.error || '')) ? 'W projekcie Google nie włączono „YouTube Data API v3” — włącz je i spróbuj za kilka minut.'
      : /quotaExceeded|dailyLimit/.test(JSON.stringify(j.error || '')) ? 'Dzienny limit zapytań klucza się wyczerpał — spróbuj jutro.'
      : /playlistNotFound/.test(JSON.stringify(j.error || '')) ? 'Nie widzę tej playlisty — sprawdź, czy jest publiczna albo „niepubliczna”, a nie prywatna. (Automatyczne „Miksy” YouTube nie mają spisu.)'
      : `YouTube odpowiedział błędem (${why}).`;
    const e = new Error(msg); e.api = true; throw e;
  }
  return j;
}
// sprawdź filmy (do 50 naraz) i zapamiętaj spisy składanek; zwraca { mixes, tracks, songs }
async function ytCheckVideos(ids) {
  const out = { mixes: 0, tracks: 0, songs: 0 }, meta = { ...(S.ytMeta || {}) }, tr = { ...(S.ytTracks || {}) };
  for (let i = 0; i < ids.length; i += 50) {
    const j = await ytApi('videos', { part: 'snippet,contentDetails', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    for (const v of j.items || []) {
      const old = meta[v.id] || {}, title = (v.snippet && v.snippet.title) || v.id;
      if (old.src === 'manual' || old.src === 'off') { meta[v.id] = { ...old, title }; if (tr[v.id]) { out.mixes++; out.tracks += mixParse(tr[v.id]).length; } else out.songs++; continue; }
      const ch = ytMixFrom((v.snippet && v.snippet.description) || '', isoDur(v.contentDetails && v.contentDetails.duration));
      if (ch) { tr[v.id] = mixText(ch) + '\n'; meta[v.id] = { src: 'auto', title }; out.mixes++; out.tracks += ch.length; }
      else { if (old.src === 'auto') delete tr[v.id]; meta[v.id] = { src: 'song', title }; out.songs++; }
    }
  }
  S.ytMeta = meta; S.ytTracks = tr; saveS();
  return out;
}
async function ytScanPlaylist(manual) {
  if (YTA.busy) return null;
  const { list, v } = parseYT(S.ytUrl || '');
  if (!ytKey()) { if (manual) toast('Najpierw wklej klucz API YouTube.'); return null; }
  if (!list && !v) { if (manual) toast('Najpierw wklej link do playlisty lub filmu YouTube (Muzyka → YouTube).'); return null; }
  YTA.busy = true; ytaStatus('Sprawdzam opisy filmów…');
  try {
    let ids = [];
    if (list && !/^(RD|UL|LL)/.test(list)) {
      let tok = '';
      for (let p = 0; p < 10; p++) {
        const j = await ytApi('playlistItems', { part: 'contentDetails', playlistId: list, maxResults: 50, ...(tok ? { pageToken: tok } : {}) });
        ids.push(...(j.items || []).map(x => x.contentDetails && x.contentDetails.videoId).filter(Boolean));
        tok = j.nextPageToken; if (!tok) break;
      }
    }
    if (v && !ids.includes(v)) ids.unshift(v);
    ids = [...new Set(ids)];
    const r = await ytCheckVideos(ids);
    S.ytScan = { url: S.ytUrl, at: Date.now(), ...r, n: ids.length }; saveS();
    ytaStatus(); MIX.key = '';
    if (manual || r.mixes) toast(`📀 ${pl(ids.length, 'film', 'filmy', 'filmów')}: ${r.mixes ? `${pl(r.mixes, 'składanka', 'składanki', 'składanek')} (${pl(r.tracks, 'utwór', 'utwory', 'utworów')})` : 'bez składanek'}, ${pl(r.songs, 'zwykły utwór', 'zwykłe utwory', 'zwykłych utworów')}.`, 5000);
    return r;
  } catch (e) {
    ytaStatus('⚠ ' + (e.api ? e.message : 'Brak połączenia z YouTube — spróbuję później.'));
    if (manual) toast(e.api ? e.message : 'Nie udało się połączyć z YouTube.');
    return null;
  } finally { YTA.busy = false; }
}
function ytaStatus(msg) {
  const el = $('#ytaSt'); if (!el) return;
  if (msg) { el.textContent = msg; return; }
  const sc = S.ytScan;
  el.textContent = !ytKey() ? 'Bez klucza spisy trzeba wklejać ręcznie (przycisk „📀 Utwory w składance”).'
    : !sc || sc.url !== S.ytUrl ? 'Ta playlista nie była jeszcze sprawdzana.'
    : `Sprawdzono ${new Date(sc.at).toLocaleString('pl-PL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}: ${pl(sc.n, 'film', 'filmy', 'filmów')}, ${pl(sc.mixes, 'składanka', 'składanki', 'składanek')}${sc.mixes ? ` (${pl(sc.tracks, 'utwór', 'utwory', 'utworów')})` : ''}.`;
}
const ytScanStale = () => ytKey() && S.ytUrl && (!S.ytScan || S.ytScan.url !== S.ytUrl || Date.now() - S.ytScan.at > 12 * 3600e3);
// film spoza sprawdzonej playlisty (np. YouTube dołożył coś po drodze) — sprawdź pojedynczo, raz na sesję
heartbeat(() => {
  if (!ytKey() || S.musicSource !== 'youtube' || YTA.busy || !YTP.ready || !YTP.player || Date.now() - YTA.last < 3000) return;
  let id = ''; try { id = (YTP.player.getVideoData() || {}).video_id; } catch { }
  if (!id || (S.ytMeta || {})[id] || YTA.tried.has(id)) return;
  YTA.tried.add(id); YTA.last = Date.now(); YTA.busy = true;
  ytCheckVideos([id]).then(r => { if (r.mixes) { MIX.key = ''; } }).catch(() => { }).finally(() => { YTA.busy = false; });
});
const startShow51 = startShow;
startShow = async function (...a) { if (S.musicSource === 'youtube' && ytScanStale()) ytScanPlaylist(false); return startShow51.apply(this, a); };
(() => {
  const yt = $('#mYT'); if (!yt) return;
  const d = document.createElement('details'); d.className = 'ytkey';
  d.innerHTML = `<summary>📀 Spisy utworów w składankach — automatycznie</summary>
    <p class="hint">Gdy na playliście są składanki (jeden film, wiele utworów), program weźmie spis z opisu filmu — „Teraz gra” pokaże wtedy bieżący utwór, a „następny” przeskoczy w obrębie składanki. Zwykłe utwory zostają bez zmian. Pobierany jest tylko tekst opisu, przez oficjalne API YouTube — potrzebny jest darmowy klucz.</p>
    <label class="field"><span>Klucz API YouTube</span><input type="text" id="ytaKey" placeholder="AIza…" autocomplete="off" spellcheck="false"></label>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn small" type="button" id="ytaGo">🔄 Sprawdź playlistę teraz</button><button class="btn small ghost" type="button" id="ytaEd">📀 Popraw spisy</button></div>
    <p class="hint" id="ytaSt"></p>
    <details class="nettips"><summary>Jak zdobyć klucz (ok. 3 minuty, za darmo)</summary><ol>
      <li>Wejdź na <b>console.cloud.google.com</b> i zaloguj się kontem Google.</li>
      <li>U góry: wybierz projekt → <b>Nowy projekt</b> → nazwa np. „Pokazy” → Utwórz.</li>
      <li>Menu → <b>Interfejsy API i usługi → Biblioteka</b> → wyszukaj <b>YouTube Data API v3</b> → <b>Włącz</b>.</li>
      <li><b>Dane logowania → Utwórz dane logowania → Klucz API</b>. Skopiuj klucz (zaczyna się od „AIza”) i wklej tutaj.</li>
    </ol><p class="hint">Klucz zostaje tylko na tym komputerze (nie trafia do zabieranego projektu). Darmowy limit wystarcza na tysiące sprawdzeń dziennie.</p></details>`;
  const anchor = yt.querySelector('#ytTest')?.closest('.row'); if (anchor) anchor.after(d); else yt.append(d);
  const k = d.querySelector('#ytaKey'); k.value = ytKey();
  k.addEventListener('keydown', e => e.stopPropagation());
  k.onchange = () => { LSG.set('ytApiKey', k.value.trim()); ytaStatus(); if (k.value.trim() && S.ytUrl) ytScanPlaylist(true); };
  d.querySelector('#ytaGo').onclick = () => { LSG.set('ytApiKey', k.value.trim()); ytScanPlaylist(true); };
  d.querySelector('#ytaEd').onclick = () => openMixEditor();
  $('#sYT')?.addEventListener('change', () => { ytaStatus(); if (ytScanStale()) ytScanPlaylist(false); });
  ytaStatus(); if (ytScanStale()) setTimeout(() => { if (S.musicSource === 'youtube') ytScanPlaylist(false); }, 4000);
})();

/* =========================================================
   Rozpoznawanie awaryjne przez internet (AudD) — gdy gra długi film / plik bez spisu utworów.
   Plik: fragment 12 s wycinany z pliku (od razu, bez czekania). YouTube: 12 s nagrania dźwięku z okna programu
   (głośniki grają dalej). Serwis zwraca też miejsce w utworze → program wylicza początek utworu i jego koniec,
   więc zwykle wystarcza jedno rozpoznanie na utwór. Rozpoznane utwory składają się w listę (można ją zapisać).
   ========================================================= */
const REC = { busy: false, last: 0, next: {}, dead: '', cap: null };
const auddTok = () => String(LSG.get('auddToken', '') || '').trim();
function mixLearned(key) {
  const L = (S.mixLearn || {})[key]; if (!L || !L.length) return null;
  const ch = L.slice().sort((a, b) => a.t - b.t).map(x => ({ t: x.t, title: x.title, end: x.end || 0 })); ch.learned = true; return ch;
}
function recItem() {
  try {
    if (S.musicSource === 'files' && Music.audio && Music.audio.src && !Music.audio.paused) {
      const f = Music.files[Music.order[Music.idx]]; if (!f || !f.fullPath) return null;
      const r = MIX.ch.get(f.fullPath);
      return { key: 'f:' + f.fullPath, f, t: Music.audio.currentTime || 0, dur: Music.audio.duration || 0, listed: !!(r && r.chapters.length >= 2) };
    }
    if (S.musicSource === 'youtube' && YTP.ready && YTP.player && YTP.player.getPlayerState && YTP.player.getPlayerState() === 1) {
      const d = YTP.player.getVideoData() || {}; if (!d.video_id) return null;
      return { key: 'y:' + d.video_id, t: YTP.player.getCurrentTime() || 0, dur: YTP.player.getDuration() || 0, listed: mixParse((S.ytTracks || {})[d.video_id] || '').length >= 2 };
    }
  } catch { }
  return null;
}
async function recCapture(sec) {   // nagranie dźwięku programu (bez wyciszania głośników)
  const st = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  st.getVideoTracks().forEach(t => t.stop());
  const tr = st.getAudioTracks()[0]; if (!tr) throw new Error('brak dźwięku');
  try {
    const rec = new MediaRecorder(new MediaStream([tr]), { mimeType: MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '' , audioBitsPerSecond: 128000 });
    const parts = []; rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
    const done = new Promise(r => { rec.onstop = r; });
    rec.start(); await new Promise(r => setTimeout(r, sec * 1000)); rec.stop(); await done;
    return new Blob(parts, { type: 'audio/webm' });
  } finally { tr.stop(); }
}
async function recognizeNow(it, manual) {
  if (REC.busy) return null;
  const tok = auddTok(); if (!tok) { if (manual) toast('Najpierw wklej klucz AudD (Muzyka → Rozpoznawanie awaryjne).'); return null; }
  it = it || recItem(); if (!it) { if (manual) toast('Włącz muzykę — rozpoznaję to, co aktualnie gra.'); return null; }
  REC.busy = true; REC.last = Date.now(); recStatus('🔍 Rozpoznaję…');
  let r, clipStart;
  try {
    if (it.f) {
      clipStart = it.t + 1;
      r = await (await fetch(nurl('recognize', it.f.fullPath) + `&start=${clipStart.toFixed(2)}&dur=12`, { method: 'POST', headers: { 'x-audd': tok } })).json();
    } else {
      clipStart = it.t;
      const blob = await recCapture(12);
      r = await (await fetch(`/native/recognize?t=${NATIVE.token}`, { method: 'POST', headers: { 'x-audd': tok }, body: blob })).json();
    }
  } catch (e) { r = { ok: false, net: true, err: 'Nie udało się nagrać ani wysłać fragmentu.' }; }
  finally { REC.busy = false; }
  LSG.set('auddUsed', (+LSG.get('auddUsed', 0) || 0) + (r && (r.ok || r.code === 900 || r.code === 901) ? 1 : 0));
  if (!r || !r.ok) {
    if (r && (r.code === 900 || r.code === 901)) { REC.dead = tok; toast('🔍 ' + r.err, 8000); }
    REC.next[it.key] = Date.now() + (r && r.net ? 60e3 : 45e3);
    recStatus('⚠ ' + ((r && r.err) || 'Błąd rozpoznawania.')); if (manual) toast('🔍 ' + ((r && r.err) || 'Błąd rozpoznawania.'));
    return null;
  }
  const all = { ...(S.mixLearn || {}) }, L = (all[it.key] || []).slice();
  if (!r.found) {
    const cur = L.filter(x => x.t <= it.t).sort((a, b) => b.t - a.t)[0]; if (cur) cur.chk = it.t;
    REC.next[it.key] = Date.now() + 40e3;
    all[it.key] = L; S.mixLearn = all; saveS();
    recStatus('🔍 Nie rozpoznano (przejście między utworami albo nagranie spoza bazy) — spróbuję za chwilę.');
    if (manual) toast('🔍 Nie rozpoznano tego fragmentu — spróbuj za kilkanaście sekund.');
    return { found: false };
  }
  const title = r.artist && r.title ? `${r.artist} – ${r.title}` : r.title || r.artist;
  let start = Math.max(0, clipStart - (r.timecode || 0)); if (start > clipStart) start = clipStart;
  const end = r.dur > 15 ? start + r.dur : 0;
  const same = L.find(x => x.title === title && Math.abs(x.t - start) < 30);
  if (same) { same.t = Math.min(same.t, start); same.end = end || same.end; same.chk = it.t; }
  else {
    for (let k = L.length - 1; k >= 0; k--) if (Math.abs(L[k].t - start) < 8) L.splice(k, 1);
    L.push({ t: Math.round(start * 10) / 10, title, end: end ? Math.round(end) : 0, chk: it.t });
  }
  L.sort((a, b) => a.t - b.t); all[it.key] = L; S.mixLearn = all; saveS();
  MIX.key = ''; REC.next[it.key] = 0;
  recStatus(`🔍 Rozpoznano: ${title}`);
  if (manual) toast(`🔍 ${title}`, 5000);
  return { found: true, title, start, end };
}
// automatycznie: tylko w trakcie pokazu, tylko długie nagrania (≥ 10 min) bez spisu utworów
heartbeat(() => {
  if (!Show.on || REC.busy || S.recAuto === false) return;
  const tok = auddTok(); if (!tok || REC.dead === tok || Date.now() - REC.last < 20000) return;
  const it = recItem(); if (!it || it.listed || it.dur < 600) return;
  const pv = REC.pos, now = Date.now(); REC.pos = { key: it.key, t: it.t, at: now };
  const seeked = pv && pv.key === it.key && Math.abs(it.t - (pv.t + (now - pv.at) / 1000)) > 10;   // przewinięcie → sprawdź od nowa
  if (seeked) REC.next[it.key] = 0;
  if (Date.now() < (REC.next[it.key] || 0)) return;
  const L = ((S.mixLearn || {})[it.key] || []).slice().sort((a, b) => a.t - b.t);
  const cur = L.filter(x => x.t <= it.t + 1).pop(), nxt = L.find(x => x.t > it.t + 1);
  if (nxt && nxt.t - it.t < 40) return;                              // następny już znany i zaraz się zacznie
  const need = !cur || (cur.end ? it.t > cur.end + 3 : (seeked && it.t - Math.max(cur.chk || 0, cur.t) > 20) || it.t - Math.max(cur.chk || 0, cur.t) > 120);
  if (!need || (cur && cur.end && it.t <= cur.end + 3)) return;
  if (it.f && it.dur && it.t > it.dur - 14) return;
  recognizeNow(it, false);
});
function recStatus(msg) {
  const el = $('#recSt'); if (!el) return;
  const used = +LSG.get('auddUsed', 0) || 0;
  el.textContent = msg || (!auddTok() ? 'Bez klucza rozpoznawanie jest wyłączone.' : `Gotowe. Wykorzystane rozpoznania na tym komputerze: ${used}${used < 300 ? ` (darmowych zostało ok. ${300 - used})` : ''}.`);
}
(() => {
  const yt = $('#mYT'); if (!yt) return;
  const d = document.createElement('details'); d.className = 'ytkey'; d.id = 'recBox';
  d.innerHTML = `<summary>📀 Składanki: tytuły i rozpoznawanie awaryjne</summary>
    <label class="field"><span>Tytuł następnego utworu pokazuj</span><span class="row" style="gap:6px;align-items:center"><input type="number" id="mixDel" min="0" max="30" step="1" style="width:70px"> <span class="hint">s po czasie ze spisu (utwory w składankach często zaczynają się odrobinę później)</span></span></label>
    <hr style="border:0;border-top:1px solid var(--line);margin:10px 0">
    <p class="hint"><b>Rozpoznawanie przez internet</b> — gdy gra długi film lub plik (od 10 min) bez spisu utworów, program co utwór wysyła 12-sekundowy fragment do serwisu <b>AudD</b> i pokazuje rozpoznany tytuł. Zwykle wystarcza jedno rozpoznanie na utwór. Rozpoznane utwory składają się w spis, który możesz zapisać w „📀 Utwory w składance”.</p>
    <label class="field"><span>Klucz AudD (api_token)</span><input type="text" id="auddKey" placeholder="np. 3f9a…" autocomplete="off" spellcheck="false"></label>
    <label class="chk"><input type="checkbox" id="recAuto"> <span>Rozpoznawaj automatycznie w trakcie pokazu</span></label>
    <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn small" type="button" id="recNow">🔍 Rozpoznaj teraz</button></div>
    <p class="hint" id="recSt"></p>
    <details class="nettips"><summary>Jak zdobyć klucz i ile to kosztuje</summary><ol>
      <li>Wejdź na <b>dashboard.audd.io</b> i załóż konto (e-mail lub Google).</li>
      <li>Skopiuj <b>API token</b> z panelu i wklej tutaj.</li>
    </ol><p class="hint">Na start 300 rozpoznań za darmo (bez karty) — to kilkanaście godzin składanek. Potem ok. 5 $ za 1000 rozpoznań. Do serwisu trafia tylko 12-sekundowy fragment dźwięku. Klucz zostaje na tym komputerze.</p></details>`;
  const ytk = yt.parentNode.querySelector('.ytkey'); (yt.parentNode || yt).insertBefore(d, yt.nextSibling);
  const del = d.querySelector('#mixDel'); del.value = mixDelay(); del.addEventListener('keydown', e => e.stopPropagation());
  del.onchange = () => { S.mixDelay = Math.max(0, Math.min(30, Math.round(+del.value || 0))); del.value = S.mixDelay; saveS(); MIX.key = ''; };
  const k = d.querySelector('#auddKey'); k.value = auddTok(); k.addEventListener('keydown', e => e.stopPropagation());
  k.onchange = () => { LSG.set('auddToken', k.value.trim()); REC.dead = ''; recStatus(); };
  const au = d.querySelector('#recAuto'); au.checked = S.recAuto !== false; au.onchange = () => { S.recAuto = au.checked; saveS(); };
  d.querySelector('#recNow').onclick = () => { LSG.set('auddToken', k.value.trim()); REC.dead = ''; recognizeNow(null, true); };
  recStatus();
})();

/* =========================================================
   Klawisz A: playlista na ekranie — co teraz gra (także utwór w składance) i co dalej.
   Kliknięcie utworu włącza go. A ponownie / Esc / 15 s bez ruchu myszy — ukryj.
   ========================================================= */
const PLO = { el: null, t: 0, sig: '' };
function plOverlayData() {
  const out = { title: '', items: [], cur: -1, src: '', mix: null };
  try {
    if (S.musicSource === 'files' && Music.files.length) {
      out.src = 'files';
      out.items = Music.order.map(k => { const f = Music.files[k]; return f ? (f.plTitle || cleanTitle(f.name.replace(/\.[^.]+$/, ''))) : '—'; });
      out.cur = Music.started ? Music.idx : -1;
    } else if (S.musicSource === 'youtube' && YTP.ready && YTP.player) {
      out.src = 'youtube';
      const ids = (YTP.player.getPlaylist && YTP.player.getPlaylist()) || [];
      const d = YTP.player.getVideoData ? YTP.player.getVideoData() || {} : {};
      out.items = ids.map(id => (YTS.titles && YTS.titles[id]) || ((S.ytMeta || {})[id] || {}).title || (id === d.video_id ? cleanTitle(d.title || '') : '') || 'utwór z playlisty');
      out.cur = YTP.inQueue ? -1 : (YTP.player.getPlaylistIndex ? YTP.player.getPlaylistIndex() : -1);
      if (!ids.length && d.title) { out.items = [cleanTitle(d.title)]; out.cur = 0; }
    } else if (S.musicSource === 'radio') out.src = 'radio';
  } catch { }
  out.title = Music.title ? cleanTitle(Music.title) : '';
  const st = mixState(); if (st) { const i = mixIdx(st.ch, st.t, st.key); if (i >= 0) out.mix = { ch: st.ch, i, seek: st.seek, key: st.key }; }
  return out;
}
function togglePlOverlay(force) {
  if (PLO.el && force !== true) { closePlOverlay(); return; }
  if (!PLO.el) {
    const el = document.createElement('div'); el.id = 'plOv'; el.className = 'plov';
    el.innerHTML = `<div class="plov-h"><div><div class="plov-k">🎵 Teraz gra</div><div class="plov-now"></div><div class="plov-mix"></div></div><button type="button" class="plov-x" title="Ukryj (A)">✕</button></div><ol class="plov-l"></ol><div class="plov-f">M następny · N poprzedni · D muzyka wł./wył. · A ukryj · kliknij utwór, żeby go włączyć</div>`;
    el.querySelector('.plov-x').onclick = closePlOverlay;
    el.addEventListener('mousemove', () => plTouch());
    el.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
    document.body.append(el); PLO.el = el; PLO.sig = '';
  }
  plDraw(true); plTouch();
}
function closePlOverlay() { if (!PLO.el) return; PLO.el.remove(); PLO.el = null; clearTimeout(PLO.t); }
function plTouch() { clearTimeout(PLO.t); PLO.t = setTimeout(closePlOverlay, 15000); }
function plDraw(scroll) {
  const el = PLO.el; if (!el) return;
  const d = plOverlayData();
  const sig = JSON.stringify([d.title, d.cur, d.items.length, d.mix && d.mix.i, d.mix && d.mix.key, Music.on]);
  if (sig === PLO.sig && !scroll) return; PLO.sig = sig;
  el.querySelector('.plov-now').textContent = !Music.on ? '🔇 muzyka wyłączona (D — włącz)' : d.title || (d.src === 'radio' ? 'radio' : '—');
  el.querySelector('.plov-mix').textContent = d.mix ? `📀 składanka: utwór ${d.mix.i + 1} z ${d.mix.ch.length}${d.mix.ch.learned ? ' (rozpoznane)' : ''}` : '';
  const L = el.querySelector('.plov-l'); L.innerHTML = '';
  if (!d.items.length) { L.innerHTML = `<li class="none">${d.src === 'radio' ? 'Gra radio — bez listy utworów.' : 'Brak listy utworów (Muzyka → Pliki albo YouTube).'}</li>`; return; }
  d.items.forEach((t, k) => {
    const li = document.createElement('li'); li.className = k === d.cur ? 'cur' : k < d.cur ? 'past' : '';
    li.innerHTML = '<span class="n"></span><span class="t"></span>'; li.querySelector('.n').textContent = k + 1; li.querySelector('.t').textContent = t;
    li.onclick = () => { plPlay(d.src, k); plTouch(); };
    L.append(li);
    if (k === d.cur && d.mix) {   // utwory składanki pod bieżącym
      const sub = document.createElement('ol'); sub.className = 'plov-sub';
      d.mix.ch.forEach((c, j) => { const s2 = document.createElement('li'); s2.className = j === d.mix.i ? 'cur' : j < d.mix.i ? 'past' : ''; s2.innerHTML = '<b></b> <span></span>'; s2.querySelector('b').textContent = mixTs(c.t); s2.querySelector('span').textContent = c.title; s2.onclick = e => { e.stopPropagation(); d.mix.seek(c.t + 0.05); MIX.jump = { key: d.mix.key, i: j, until: c.t + mixDelay() + 2 }; MIX.key = ''; plTouch(); setTimeout(() => plDraw(), 400); }; sub.append(s2); });
      L.append(sub);
    }
  });
  if (scroll || true) { const c = L.querySelector('.plov-sub li.cur') || L.querySelector('li.cur'); if (c) c.scrollIntoView({ block: 'center' }); }
}
function plPlay(src, k) {
  try {
    if (src === 'files') { if (!Music.on) Music.toggle(); Music.idx = k; Music.playFile(); }
    else if (src === 'youtube' && YTP.player && YTP.player.playVideoAt) { if (!Music.on) Music.toggle(); YTP.player.playVideoAt(k); }
  } catch { }
  setTimeout(() => plDraw(true), 600);
}
heartbeat(() => { if (PLO.el) plDraw(false); });
// Esc najpierw chowa playlistę (nie kończy pokazu)
document.addEventListener('keydown', e => { if (PLO.el && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePlOverlay(); } }, true);
const exitShow52 = exitShow; exitShow = function (...a) { closePlOverlay(); return exitShow52.apply(this, a); };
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
