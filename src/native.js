// Natywna obróbka plików: miniatury, wersje 4K zdjęć, dane i przygotowanie filmów.
// Działa w procesie głównym aplikacji (sharp + ffmpeg + wątki dla HEIC) — nic nie obciąża okna pokazu.
const fs = require('fs'), fsp = fs.promises, path = require('path'), os = require('os'), crypto = require('crypto');
const { spawn } = require('child_process');
const { Worker } = require('worker_threads');
const sharp = require('sharp');
const { IMG, VID, AUD, scan: scanDir } = require('./scan');

const DISP_MAX = 3840;

function createNative({ cacheDir, ffmpegPath, log = () => { } }) {
  for (const d of ['thumbs', 'disp', 'meta', 'video']) fs.mkdirSync(path.join(cacheDir, d), { recursive: true });
  const cpus = Math.max(1, os.cpus().length);
  sharp.concurrency(Math.max(1, cpus - 1));
  sharp.cache({ memory: 256, items: 50 });

  /* --- pula wątków HEIC --- */
  const pool = [], waiting = [], jobs = new Map(); let jid = 0;
  const poolSize = Math.max(1, Math.min(4, cpus - 1));
  function worker() {
    const w = new Worker(path.join(__dirname, 'imgworker.js'));
    w.busy = false;
    w.on('message', m => { const j = jobs.get(m.id); jobs.delete(m.id); w.busy = false; next(); if (!j) return; m.error ? j.rej(new Error(m.error)) : j.res(m); });
    w.on('error', e => { log('worker', e); const i = pool.indexOf(w); if (i >= 0) pool.splice(i, 1); });
    pool.push(w); return w;
  }
  function next() {
    if (!waiting.length) return;
    let w = pool.find(x => !x.busy); if (!w && pool.length < poolSize) w = worker();
    if (!w) return;
    const j = waiting.shift(); w.busy = true; w.postMessage({ id: j.id, path: j.path });
  }
  const decodeHeic = p => new Promise((res, rej) => { const id = ++jid; jobs.set(id, { res, rej }); waiting.push({ id, path: p }); next(); });

  /* --- pomocnicze --- */
  const keyOf = (p, st) => crypto.createHash('sha1').update(`${path.basename(p).toLowerCase()}|${st.size}|${Math.round(st.mtimeMs / 1000)}`).digest('hex').slice(0, 24);
  const cp = (dir, k, ext) => path.join(cacheDir, dir, k + ext);
  const exists = p => fsp.access(p).then(() => true, () => false);
  function run(args, onErr) {
    return new Promise(res => {
      const pr = spawn(ffmpegPath, args, { windowsHide: true });
      let err = '', out = '';
      pr.stderr.on('data', d => { err += d; if (err.length > 200000) err = err.slice(-100000); onErr && onErr(String(d)); });
      pr.stdout.on('data', d => { out += d; if (out.length > 100000) out = out.slice(-50000); });
      pr.on('close', code => res({ code, err, out }));
      pr.on('error', e => res({ code: -1, err: String(e), out }));
    });
  }
  async function dHash(img) {   // ten sam algorytm co w przeglądarce (9×8, jasność)
    const { data, info } = await img.resize(9, 8, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const g = []; for (let i = 0; i < 72; i++) g.push(data[i * info.channels] * 0.299 + data[i * info.channels + 1] * 0.587 + data[i * info.channels + 2] * 0.114);
    const h = [0, 0]; let bit = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++, bit++) if (g[y * 9 + x] > g[y * 9 + x + 1]) h[bit >> 5] |= (1 << (bit & 31));
    return [h[0] >>> 0, h[1] >>> 0];
  }

  /* --- zdjęcia --- */
  async function analyzeImage(p, k, want) {
    const ext = path.extname(p).toLowerCase(), heic = ext === '.heic' || ext === '.heif';
    let base, w, h;
    if (heic) {
      const d = await decodeHeic(p);
      base = sharp(d.data, { raw: { width: d.width, height: d.height, channels: 4 } }); w = d.width; h = d.height;
    } else {
      base = sharp(p, { failOn: 'none', limitInputPixels: false }).rotate();
      const m = await sharp(p, { failOn: 'none', limitInputPixels: false }).metadata();
      w = m.width; h = m.height; if (m.orientation >= 5) [w, h] = [h, w];
    }
    await base.clone().resize(420, 420, { fit: 'inside' }).jpeg({ quality: 80 }).toFile(cp('thumbs', k, '.jpg'));
    const hash = await dHash(base.clone());
    const needDisp = heic || Math.max(w, h) > 1920;
    if (needDisp && want && (heic || Math.max(w, h) > want)) await base.clone().resize(want, want, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toFile(cp('disp', `${k}_${want}`, '.jpg'));
    return { kind: 'image', w, h, hash, needDisp, heic };
  }

  /* --- filmy --- */
  function parseProbe(err) {
    const r = {};
    const d = err.match(/Duration: (\d+):(\d+):([\d.]+)/); if (d) r.dur = +d[1] * 3600 + +d[2] * 60 + +d[3];
    const v = err.match(/Stream #\d+:\d+[^\n]*?: Video: (\w+)[^\n]*?, (\d{2,5})x(\d{2,5})[^\n]*/);
    if (v) { r.codec = v[1]; r.vw = +v[2]; r.vh = +v[3]; const f = v[0].match(/([\d.]+) fps/); if (f) r.fps = +f[1]; const b = v[0].match(/(\d+) kb\/s/); if (b) r.kbps = +b[1]; }
    const rot = err.match(/rotation of (-?[\d.]+) degrees/) || err.match(/rotate\s*:\s*(-?\d+)/);
    r.rot = rot ? ((Math.round(+rot[1]) % 360) + 360) % 360 : 0;
    r.audio = /Stream #\d+:\d+[^\n]*: Audio:/.test(err);
    const ct = err.match(/creation_time\s*:\s*(\S+)/); if (ct) r.created = ct[1];
    return r;
  }
  async function probe(p) { return parseProbe((await run(['-hide_banner', '-i', p])).err); }
  async function analyzeVideo(p, k) {
    const pr = await probe(p);
    if (!pr.vw) throw new Error('Nie rozpoznano filmu');
    const t = Math.max(0, Math.min(1, (pr.dur || 2) / 3));
    const thumb = cp('thumbs', k, '.jpg');
    let r = await run(['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', p, '-frames:v', '1', '-vf', 'scale=420:420:force_original_aspect_ratio=decrease', '-q:v', '4', '-y', thumb]);
    if (r.code !== 0 || !(await exists(thumb))) r = await run(['-hide_banner', '-loglevel', 'error', '-i', p, '-frames:v', '1', '-vf', 'scale=420:420:force_original_aspect_ratio=decrease', '-q:v', '4', '-y', thumb]);
    const hash = (await exists(thumb)) ? await dHash(sharp(thumb)) : [0, 0];
    const sw = pr.rot === 90 || pr.rot === 270;
    return { kind: 'video', w: sw ? pr.vh : pr.vw, h: sw ? pr.vw : pr.vh, hash, dur: pr.dur || null, codec: pr.codec, fps: pr.fps || null, kbps: pr.kbps || null, rot: pr.rot };
  }

  /* --- analiza z pamięcią podręczną --- */
  const active = new Map(); let running = 0; const aq = [];
  const aLimit = Math.max(2, cpus);
  async function dispSizes(k) { const out = []; for (const s of [1920, 3840]) if (await exists(cp('disp', `${k}_${s}`, '.jpg'))) out.push(s); if (await exists(cp('disp', k, '.jpg'))) out.push(3840); return [...new Set(out)]; }
  async function analyze(p, want) {
    const st = await fsp.stat(p), k = keyOf(p, st), mp = cp('meta', k, '.json');
    try { const m = JSON.parse(await fsp.readFile(mp, 'utf8')); if (await exists(cp('thumbs', k, '.jpg'))) return { key: k, ...m, dispAt: await dispSizes(k) }; } catch { }
    if (active.has(k)) return active.get(k);
    const job = (async () => {
      if (running >= aLimit) await new Promise(r => aq.push(r));
      running++;
      try {
        const ext = path.extname(p).toLowerCase();
        const m = VID.has(ext) ? await analyzeVideo(p, k) : await analyzeImage(p, k, want || 3840);
        await fsp.writeFile(mp, JSON.stringify(m));
        return { key: k, ...m, dispAt: await dispSizes(k) };
      } finally { running--; const n = aq.shift(); if (n) n(); active.delete(k); }
    })();
    active.set(k, job);
    return job;
  }
  async function cacheFile(p, kind, max) {
    const st = await fsp.stat(p), k = keyOf(p, st);
    // brak miniatury (np. ten sam plik w innym folderze albo wyczyszczona pamięć podręczna) — tworzona od razu, na żądanie
    if (kind === 'thumb') { const f = cp('thumbs', k, '.jpg'); if (await exists(f)) return f; try { await analyze(p); } catch { } return (await exists(f)) ? f : null; }
    if (kind !== 'disp') return null;
    // najpierw w żądanym rozmiarze, potem dowolna gotowa wersja
    for (const f of [max && cp('disp', `${k}_${max}`, '.jpg'), cp('disp', `${k}_3840`, '.jpg'), cp('disp', `${k}_1920`, '.jpg'), cp('disp', k, '.jpg')].filter(Boolean)) if (await exists(f)) return f;
    if (max) { try { await ensureDisp(p, max); } catch { } for (const f of [cp('disp', `${k}_${max}`, '.jpg'), cp('disp', k, '.jpg')]) if (await exists(f)) return f; }   // wersja do pokazu — też na żądanie
    return null;
  }
  // miniatura slajdu dla pilota w telefonie (obrót, para zdjęć obok siebie) — tworzona tutaj, okno pokazu nic nie liczy
  async function slideThumb(list) {
    const parts = [];
    for (const x of (list || []).slice(0, 2)) { const f = await cacheFile(x.path, 'thumb').catch(() => null); if (f) parts.push({ f, rot: ((Math.round(+x.rot || 0) % 360) + 360) % 360 }); }
    if (!parts.length) return null;
    if (parts.length === 1 && !parts[0].rot) return parts[0].f;
    const out = path.join(cacheDir, 'thumbs', 'rs_' + crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 24) + '.jpg');
    if (await exists(out)) return out;
    const H = 240;
    const b = await Promise.all(parts.map(x => sharp(x.f).rotate(x.rot).resize({ height: H }).jpeg({ quality: 80 }).toBuffer({ resolveWithObject: true })));
    if (b.length === 1) await fsp.writeFile(out, b[0].data);
    else await sharp({ create: { width: b[0].info.width + 6 + b[1].info.width, height: H, channels: 3, background: '#000000' } })
      .composite([{ input: b[0].data, left: 0, top: 0 }, { input: b[1].data, left: b[0].info.width + 6, top: 0 }]).jpeg({ quality: 78 }).toFile(out);
    return out;
  }
  // przygotuj wersję zdjęcia w danym rozmiarze (gdy trzeba) — wywoływane w kolejności pokazu
  async function ensureDisp(p, max) {
    const st = await fsp.stat(p), k = keyOf(p, st), f = cp('disp', `${k}_${max}`, '.jpg');
    if (await exists(f)) return true;
    const ext = path.extname(p).toLowerCase(), heic = ext === '.heic' || ext === '.heif';
    let base;
    if (heic) { const d = await decodeHeic(p); base = sharp(d.data, { raw: { width: d.width, height: d.height, channels: 4 } }); }
    else base = sharp(p, { failOn: 'none', limitInputPixels: false }).rotate();
    const m = heic ? null : await sharp(p, { failOn: 'none', limitInputPixels: false }).metadata();
    if (!heic && Math.max(m.width, m.height) <= max) return false;   // oryginał jest wystarczająco mały
    await base.resize(max, max, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toFile(f);
    return true;
  }
  // pliki pamięci podręcznej danego pliku (do przeniesienia projektu)
  async function cacheFilesOf(p) {
    const st = await fsp.stat(p), k = keyOf(p, st), out = [];
    for (const d of ['thumbs', 'disp', 'meta', 'video']) { let ents = []; try { ents = await fsp.readdir(path.join(cacheDir, d)); } catch { } for (const e of ents) if (e.startsWith(k)) out.push(path.join(cacheDir, d, e)); }
    return out;
  }

  /* --- przygotowanie filmów (kodowanie do H.264 w jakości bliskiej oryginałowi) --- */
  let enc = null;
  async function encoders() {
    if (enc) return enc;
    const list = [];
    for (const e of ['h264_nvenc', 'h264_qsv', 'h264_amf']) {
      const r = await run(['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=320x240:d=0.3', '-c:v', e, '-f', 'null', '-']);
      if (r.code === 0) list.push(e);
    }
    list.push('libx264');
    enc = list; log('kodery wideo:', list.join(', '));
    return enc;
  }
  function encArgs(e) {
    if (e === 'h264_nvenc') return ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '19', '-b:v', '0', '-profile:v', 'high'];
    if (e === 'h264_qsv') return ['-c:v', 'h264_qsv', '-preset', 'slower', '-global_quality', '20', '-profile:v', 'high'];
    if (e === 'h264_amf') return ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'cqp', '-qp_i', '18', '-qp_p', '20', '-profile:v', 'high'];
    return ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-profile:v', 'high'];
  }
  const PQ = { list: [], cur: null, done: new Map(), failed: new Map() };
  async function preparedPath(p, max) { const st = await fsp.stat(p), k = keyOf(p, st); for (const s of [max, 3840, 1920]) { const f = cp('video', `${k}_${s}`, '.mp4'); if (await exists(f)) return f; } return null; }
  function prepEnqueue(p, max = DISP_MAX) {
    if (PQ.list.some(x => x.p === p) || (PQ.cur && PQ.cur.p === p)) return;
    PQ.list.push({ p, max, pct: 0 }); prepNext();
  }
  async function prepNext() {
    if (PQ.cur || !PQ.list.length) return;
    const job = PQ.cur = PQ.list.shift();
    try {
      const st = await fsp.stat(job.p), k = keyOf(job.p, st), out = cp('video', `${k}_${job.max}`, '.mp4'), tmp = out + '.part.mp4';
      if (await exists(out)) { PQ.done.set(job.p, out); return; }
      const pr = await probe(job.p), dur = pr.dur || 0;
      const vf = [`scale='if(gte(iw,ih),min(${job.max},iw),-2)':'if(gte(iw,ih),-2,min(${job.max},ih))'`];
      if ((pr.fps || 0) > 61) vf.push('fps=60');
      let ok = false;
      for (const e of await encoders()) {
        const args = ['-hide_banner', '-y', '-i', job.p, '-map', '0:v:0', '-map', '0:a:0?', '-vf', vf.join(','), ...encArgs(e), '-pix_fmt', 'yuv420p',
          '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', tmp];
        const r = await new Promise(res => {
          const pr2 = spawn(ffmpegPath, args, { windowsHide: true }); let err = '';
          try { os.setPriority(pr2.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { }
          pr2.stdout.on('data', d => { const m = String(d).match(/out_time_ms=(\d+)/g); if (m && dur) job.pct = Math.min(99, Math.round(+m[m.length - 1].split('=')[1] / 1e6 / dur * 100)); });
          pr2.stderr.on('data', d => { err += d; if (err.length > 50000) err = err.slice(-20000); });
          pr2.on('close', code => res({ code, err })); pr2.on('error', e2 => res({ code: -1, err: String(e2) }));
        });
        if (r.code === 0) { ok = true; job.enc = e; break; }
        log('kodowanie nie powiodło się (' + e + '):', r.err.slice(-300));
      }
      if (!ok) throw new Error('kodowanie nie powiodło się');
      await fsp.rename(tmp, out);
      PQ.done.set(job.p, out); job.pct = 100;
    } catch (e) { PQ.failed.set(job.p, String(e.message || e)); }
    finally { PQ.cur = null; setImmediate(prepNext); }
  }
  function prepStatus() {
    return { current: PQ.cur ? { path: PQ.cur.p, pct: PQ.cur.pct } : null, queued: PQ.list.map(x => x.p), done: PQ.done.size, failed: [...PQ.failed.entries()].map(([p, e]) => ({ path: p, error: e })), encoder: enc ? enc[0] : null };
  }

  /* --- przeglądanie folderu (wspólne z wersją na iPada) --- */
  const scan = (root, want) => scanDir(root, want);
  // metadane EXIF (zapas dla nietypowo zapisanych HEIC): sharp wyciąga blok EXIF, exifr go odczytuje
  async function exif(p, pick) {
    const m = await sharp(p, { failOn: 'none' }).metadata();
    if (!m.exif) return {};
    let b = m.exif; if (b.slice(0, 6).toString('latin1') === 'Exif\0\0') b = b.slice(6);
    const exifr = require('exifr');
    return (await exifr.parse(b, { pick, reviveValues: false, translateValues: false, mergeOutput: true, tiff: true, exif: true }).catch(() => null)) || {};
  }
  async function loudness(p) {
    const st = await fsp.stat(p), k = keyOf(p, st), f = cp('loud', k, '.json');
    try { return JSON.parse(await fsp.readFile(f, 'utf8')); } catch { }
    const pr = await probe(p); let r = { lufs: null, audio: !!pr.audio };
    if (pr.audio) {
      const x = await run(['-hide_banner', '-nostats', '-i', p, '-vn', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-']);
      const m = x.err.match(/Integrated loudness:\s*\n\s*I:\s*(-?[\d.]+)\s*LUFS/); if (m) r.lufs = +m[1];
    }
    await fsp.mkdir(path.join(cacheDir, 'loud'), { recursive: true }); await fsp.writeFile(f, JSON.stringify(r)).catch(() => { });
    return r;
  }
  async function highlights(p, target = 45) {
    const pr = await probe(p), dur = pr.dur || 0;
    if (dur < 60) return { dur, clips: [] };
    const n = Math.ceil(dur), loud = new Array(n).fill(-90), move = new Array(n).fill(0);
    if (pr.audio) {
      const r = await run(['-hide_banner', '-i', p, '-vn', '-af', 'aresample=8000,asetnsamples=8000,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level', '-f', 'null', '-']);
      let i = 0; for (const m of r.err.matchAll(/RMS_level=(-?[\d.]+|-inf)/g)) { if (i < n) loud[i] = m[1] === '-inf' ? -90 : +m[1]; i++; }
    }
    { const r = await run(['-hide_banner', '-i', p, '-an', '-vf', "fps=2,scale=160:-2,select='gte(scene,0)',metadata=print:key=lavfi.scene_score", '-f', 'null', '-']);
      let i = 0; for (const m of r.err.matchAll(/scene_score=([\d.]+)/g)) { const s = Math.floor(i / 2); if (s < n) move[s] = Math.max(move[s], +m[1]); i++; } }
    const norm = a => { const lo = Math.min(...a), hi = Math.max(...a); return a.map(v => hi > lo ? (v - lo) / (hi - lo) : 0); };
    const L = norm(loud), M = norm(move), sc = L.map((v, i) => v * 0.65 + M[i] * 0.35);
    const W = 8, win = []; for (let i = 0; i + W <= n; i++) { let s = 0; for (let k = 0; k < W; k++) s += sc[i + k]; win.push([s / W, i]); }
    win.sort((a, b) => b[0] - a[0]);
    const clips = []; let total = 0;
    for (const [, s] of win) { if (total >= target) break; if (clips.some(c => s < c[1] + 2 && s + W > c[0] - 2)) continue; clips.push([s, s + W]); total += W; }
    clips.sort((a, b) => a[0] - b[0]);
    return { dur, clips };
  }
  async function strip(p) {
    const st = await fsp.stat(p), k = keyOf(p, st), f = cp('strip', k, '.jpg');
    if (await exists(f)) return f;
    await fsp.mkdir(path.join(cacheDir, 'strip'), { recursive: true });
    const pr = await probe(p), d = Math.max(1, pr.dur || 10);
    const r = await run(['-hide_banner', '-loglevel', 'error', '-i', p, '-vf', `fps=${(10 / d).toFixed(4)},scale=200:-2,tile=10x1`, '-frames:v', '1', '-q:v', '5', '-y', f]);
    return r.code === 0 && (await exists(f)) ? f : null;
  }
  function shutdown() { for (const w of pool) w.terminate(); }
  const trash = async p => { const { shell } = require('electron'); await shell.trashItem(p); };
  // Zapora Windows: czy telefon może się połączyć w obecnej sieci (sieć „publiczna” zwykle blokuje)
  const psq = x => String(x).replace(/'/g, "''");
  const ps = (script, ms = 25000) => new Promise(res => {
    require('child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true, timeout: ms, maxBuffer: 4e6 }, (err, out, errOut) => res({ err, out: String(out || ''), errOut: String(errOut || '') }));
  });
  const netcheck = async () => {
    if (process.platform !== 'win32') return { ok: true, na: true };
    const exe = psq(process.execPath);
    // szybko: tylko reguły o nazwie programu („Pokazy…”) i nasze — bez przeszukiwania wszystkich filtrów (to potrafi trwać minutę)
    const r = await ps(`$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$exe='${exe}'
$p=@(Get-NetConnectionProfile | ForEach-Object { @{ a=[string]$_.InterfaceAlias; c=[string]$_.NetworkCategory; n=[string]$_.Name } })
$rules=@(Get-NetFirewallRule -Direction Inbound | Where-Object { $_.DisplayName -like 'Pokazy*' -and [string]$_.Enabled -eq 'True' })
$app=@($rules | ForEach-Object { $f=[Environment]::ExpandEnvironmentVariables([string](($_ | Get-NetFirewallApplicationFilter).Program)); @{ name=[string]$_.DisplayName; act=[string]$_.Action; prof=[string]$_.Profile; prog=$f; mine=($f -ieq $exe -or $f -eq 'Any' -or $f -like '*\pokazy.exe') } })
$fw=@(Get-NetFirewallProfile | ForEach-Object { @{ n=[string]$_.Name; on=[string]$_.Enabled } })
@{ profiles=$p; app=$app; fw=$fw } | ConvertTo-Json -Depth 4 -Compress`, 60000);
    let d; try { d = JSON.parse(r.out.trim() || 'x'); } catch { return { ok: false, err: (r.err && r.err.killed ? 'Sprawdzanie trwało za długo.' : '') + (r.errOut || r.out || (r.err && r.err.message) || '').trim().slice(0, 300) }; }
    const arr = x => Array.isArray(x) ? x : x ? [x] : [];
    const profiles = arr(d.profiles), app = arr(d.app), fw = arr(d.fw);
    const allowed = new Set(); let blocked = false;
    const add = s => { for (const x of String(s).split(/,\s*/)) allowed.add(x.trim()); };
    for (const r of app) { if (r.act === 'Block' && (r.mine || /pokazy\.exe$/i.test(r.prog))) blocked = true; else if (r.act === 'Allow' && (r.mine || r.name === 'Pokazy - pilot (telefon)')) add(r.prof); }
    const fwOn = n => { const f = fw.find(x => x.n === n); return !f || f.on === 'True'; };
    const nets = profiles.map(x => { const cat = x.c === 'DomainAuthenticated' ? 'Domain' : x.c; return { name: x.n, alias: x.a, cat, ok: !fwOn(cat) || allowed.has('Any') || allowed.has(cat) }; });
    return { ok: true, blocked, nets, rules: app.length, problem: blocked || nets.some(n => !n.ok) };
  };
  const netfix = async (uiHook) => {
    if (process.platform !== 'win32') return { ok: true, na: true };
    const os = require('os'), fs = require('fs'), path = require('path');
    const f = path.join(os.tmpdir(), 'pokazy-zapora.ps1'), done = path.join(os.tmpdir(), 'pokazy-zapora.txt'), exe = psq(process.execPath);
    try { fs.unlinkSync(done); } catch { }
    // BOM — Windows PowerShell 5 bez niego czyta polskie litery w ścieżce (np. nazwa użytkownika) błędnie
    fs.writeFileSync(f, '\ufeff' + `$ErrorActionPreference='SilentlyContinue'
$exe='${exe}'
Get-NetFirewallRule -Direction Inbound | Where-Object { $_.DisplayName -like 'Pokazy*' -and [string]$_.Action -eq 'Block' } | Remove-NetFirewallRule
Remove-NetFirewallRule -DisplayName 'Pokazy - pilot (telefon)'
Remove-NetFirewallRule -DisplayName 'Pokazy - aplikacja'
New-NetFirewallRule -DisplayName 'Pokazy - pilot (telefon)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8765-8768 -Profile Any | Out-Null
New-NetFirewallRule -DisplayName 'Pokazy - aplikacja' -Direction Inbound -Action Allow -Program $exe -Profile Any | Out-Null
$ok = [bool](Get-NetFirewallRule -DisplayName 'Pokazy - pilot (telefon)')
Set-Content -LiteralPath '${psq(done)}' -Value ($(if ($ok) { 'OK' } else { 'FAIL' })) -Encoding ASCII
`, 'utf8');
    try { uiHook && uiHook(true); } catch { }   // okna Pokazów w dół — okno Windows „Tak / Nie” nie schowa się pod nimi
    const r = await ps(`try { Start-Process -FilePath powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','"${psq(f)}"' -ErrorAction Stop; 'STARTED' } catch { 'CANCEL ' + $_.Exception.Message }`, 180000);
    try { uiHook && uiHook(false); } catch { }
    try { fs.unlinkSync(f); } catch { }
    if (/CANCEL/.test(r.out)) return { ok: false, cancelled: /cancel|anulow/i.test(r.out), err: r.out.replace(/^CANCEL\s*/, '').trim().slice(0, 300) };
    let res = ''; try { res = fs.readFileSync(done, 'utf8').trim(); fs.unlinkSync(done); } catch { }
    if (res !== 'OK') return { ok: false, ran: !!res, err: res ? 'Windows nie pozwolił dodać reguły zapory (może zaporą zarządza firma albo antywirus).' : 'Naprawa nie wykonała się (okno administratora nie uruchomiło skryptu).' };
    const c = await netcheck();
    return { ok: !c.ok || !c.problem, ran: true, check: c };
  };
  // rozdziały zapisane w pliku (MP3 ID3 CHAP, MP4/M4A, MKV, WEBM) — przez ffmpeg, bez dekodowania dźwięku
  const chapters = async p => {
    const r = await run(['-hide_banner', '-nostdin', '-i', p, '-f', 'ffmetadata', '-']);
    const out = [], un = v => v.replace(/\\(.)/g, '$1');
    let cur = null, tb = 1 / 1000;
    for (const line of String(r.out || '').split(/\r?\n/)) {
      if (line === '[CHAPTER]') { cur = { s: 0, title: '' }; tb = 1 / 1000; out.push(cur); continue; }
      if (!cur) continue;
      if (line.startsWith('[')) { cur = null; continue; }
      const i = line.indexOf('='); if (i < 0) continue;
      const k = line.slice(0, i).toLowerCase(), v = line.slice(i + 1);
      if (k === 'timebase') { const m = v.match(/(\d+)\/(\d+)/); if (m) tb = +m[1] / +m[2]; cur.tb = tb; }
      else if (k === 'start') cur.s = +v;
      else if (k === 'title') cur.title = un(v).trim();
    }
    return out.map((c, i) => ({ t: Math.round(c.s * (c.tb || 1 / 1000) * 100) / 100, title: c.title || `Utwór ${i + 1}` }));
  };
  // krótki fragment dźwięku (do rozpoznania utworu) — MP3 mono
  const clip = async (p, start, dur) => {
    const f = path.join(os.tmpdir(), `pokazy-klip-${process.pid}-${Date.now()}.mp3`);
    const r = await run(['-hide_banner', '-nostdin', '-y', '-ss', String(Math.max(0, +start || 0)), '-t', String(Math.min(20, Math.max(4, +dur || 12))), '-i', p, '-vn', '-ac', '1', '-ar', '44100', '-b:a', '128k', f]);
    try { return r.code === 0 ? await fsp.readFile(f) : null; } catch { return null; } finally { fsp.unlink(f).catch(() => { }); }
  };
  return { chapters, clip, trash, netcheck, netfix, analyze, ensureDisp, slideThumb, cacheFilesOf, cacheDir, exif, strip, highlights, loudness, cacheFile, probe, preparedPath, prepEnqueue, prepStatus, encoders, scan, shutdown, IMG, VID, AUD };
}
module.exports = { createNative };
