/* PCAM — fast export. Every frame is rendered on its own and encoded with WebCodecs (through the
   Mediabunny library in lib/), so export is faster than real time, goes up to 4K, and keeps going
   when you switch to another tab. Sound is mixed offline. Browsers that can't do this keep the old
   real-time export. */
'use strict';

let MBP = null;
const mbLoad = () => MBP || (MBP = import('./lib/mediabunny.min.mjs'));
const fastOk = () => typeof VideoEncoder === 'function' && typeof AudioEncoder === 'function' && typeof VideoDecoder === 'function' && typeof VideoFrame === 'function' && typeof OfflineAudioContext === 'function' && localStorage.getItem('pcam.fastExport') !== '0';
let xRun = null;                                 // the export in progress
const xClip = new Map(), xLay = new Map();       // clip / layer id -> picture for the frame being rendered
HOOKS.source.push(c => (xRun && xClip.get(c.id)) || null);

/* ---------------- reading the original files ---------------- */
async function srcBlob(a) { return a.file || (await (await fetch(a.origUrl || a.url)).blob()); }
const xInputs = new Map();
async function mbInput(a) {
  if (xInputs.has(a.id)) return xInputs.get(a.id);
  const M = await mbLoad();
  const p = srcBlob(a).then(b => new M.Input({ formats: M.ALL_FORMATS, source: new M.BlobSource(b) }));
  xInputs.set(a.id, p); return p;
}
function closeInputs() { for (const p of xInputs.values()) p.then(i => { try { i.dispose && i.dispose(); } catch (e) { } }).catch(() => { }); xInputs.clear(); }

// a feed hands out one picture per requested timestamp (timestamps mostly go forward)
async function makeFeed(a, ts, maxEdge) {
  const M = await mbLoad();
  try {
    const input = await mbInput(a), vt = await input.getPrimaryVideoTrack();
    if (vt && await vt.canDecode()) {
      const big = Math.max(vt.displayWidth, vt.displayHeight), opt = { poolSize: 3 };
      if (big > maxEdge * 1.5) { const s = maxEdge * 1.5 / big; opt.width = Math.round(vt.displayWidth * s / 2) * 2; opt.height = Math.round(vt.displayHeight * s / 2) * 2; opt.fit = 'fill'; }
      const sink = new M.CanvasSink(vt, opt), gen = sink.canvasesAtTimestamps(ts);
      return { kind: 'codec', async next() { const r = await gen.next(); return r.done || !r.value ? null : r.value.canvas; }, close() { gen.return().catch(() => { }); } };
    }
  } catch (e) { console.warn('fast reader unavailable for', a.name, e); }
  // fallback: seek a hidden video element to each timestamp
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  const url = URL.createObjectURL(await srcBlob(a)); v.src = url;
  await new Promise(r => { v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); setTimeout(r, 8000); });
  const cv = document.createElement('canvas'), cx = cv.getContext('2d'); let k = 0;
  return {
    kind: 'seek',
    async next() {
      const t = ts[k++]; if (t == null || !v.videoWidth) return null;
      if (Math.abs(v.currentTime - t) > 1e-3) await new Promise(r => { v.addEventListener('seeked', r, { once: true }); v.currentTime = t; setTimeout(r, 3000); });
      if (cv.width !== v.videoWidth) { cv.width = v.videoWidth; cv.height = v.videoHeight; }
      cx.drawImage(v, 0, 0); return cv;
    },
    close() { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  };
}

// which frames need which file, at which source time
function planFeeds(fps, N) {
  layout(); const byClip = new Map(), feeds = [];
  for (let i = 0; i < N; i++) {
    const t = i / fps, c = clipAt(t); if (!c) continue; const a = assets[c.asset]; if (!a || a.type !== 'video') continue;
    let f = byClip.get(c.id); if (!f) { f = { kind: 'clip', id: c.id, c, a, idx: [], ts: [] }; byClip.set(c.id, f); feeds.push(f); }
    f.idx.push(i); f.ts.push(clamp(srcAt(c, t - c._s), 0, Math.max(0, (a.duration || 0) - 1e-3)));
  }
  for (const y of S.layers || []) {
    if (y.type !== 'media') continue; const a = assets[y.asset]; if (!a || a.type !== 'video') continue;
    const f = { kind: 'layer', id: y.id, a, idx: [], ts: [] };
    for (let i = Math.max(0, Math.floor(y.start * fps)); i < N; i++) {
      const t = i / fps, local = t - y.start; if (local < 0) continue; if (local >= y.end - y.start) break;
      f.idx.push(i); f.ts.push(clamp((y.in || 0) + local * (y.speed || 1), 0, Math.max(0, (a.duration || 0) - 1e-3)));
    }
    if (f.idx.length) feeds.push(f);
  }
  feeds.forEach(f => { f.k = 0; f.cur = null; f.feed = null; });
  return feeds;
}
async function prepareFrame(feeds, i, maxEdge) {
  for (const f of feeds) {
    if (f.done) continue;
    if (f.idx[f.k] !== i) { if (f.k >= f.idx.length || i > f.idx[f.idx.length - 1]) { f.done = true; if (f.feed) f.feed.close(); } continue; }
    let pic = null;
    if (f.kind === 'clip' && f.c.reverse && !f.c.freeze && typeof revCache !== 'undefined') {
      const e = revCache[revKey(f.c)];
      if (e && e.state === 'ready' && e.frames.length) { const j = clamp(Math.round((f.ts[f.k] - f.c.in) * e.fps), 0, e.frames.length - 1); const nb = await createImageBitmap(e.frames[j]); const ob = f.bm; pic = f.bm = nb; f.cur = nb; xClip.set(f.id, nb); if (ob) ob.close(); }
    }
    if (!pic) { if (!f.feed) f.feed = await makeFeed(f.a, f.ts.slice(f.k), maxEdge); pic = await f.feed.next(); }
    if (pic) f.cur = pic; f.k++;
    if (f.cur) (f.kind === 'clip' ? xClip : xLay).set(f.id, f.cur);
  }
}

/* ---------------- sound, mixed offline ---------------- */
const pcmFull = new Map();
async function decodeRange(a, from, to) {
  if (!(to > from)) return null;
  try {
    const M = await mbLoad(), input = await mbInput(a), at = await input.getPrimaryAudioTrack();
    if (!at) return null;
    if (!(await at.canDecode())) throw new Error('cannot decode');
    const sink = new M.AudioBufferSink(at), parts = [];
    for await (const w of sink.buffers(from, to)) parts.push(w);
    if (!parts.length) return null;
    const sr = parts[0].buffer.sampleRate, ch = Math.min(2, Math.max(...parts.map(p => p.buffer.numberOfChannels)));
    const n = Math.max(1, Math.ceil((to - from) * sr)), out = new AudioBuffer({ length: n, numberOfChannels: ch, sampleRate: sr });
    for (const p of parts) {
      const o = Math.round((p.timestamp - from) * sr), b = p.buffer;
      for (let c = 0; c < ch; c++) {
        let d = b.getChannelData(Math.min(c, b.numberOfChannels - 1)); let at0 = o;
        if (at0 < 0) { d = d.subarray(-at0); at0 = 0; }
        if (at0 >= n) continue; if (d.length > n - at0) d = d.subarray(0, n - at0);
        out.copyToChannel(d, c, at0);
      }
    }
    return out;
  } catch (e) {
    // fallback: decode the whole file once with Web Audio
    let full = pcmFull.get(a.id);
    if (!full) { full = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await srcBlob(a)).arrayBuffer()).catch(() => null); pcmFull.set(a.id, full); }
    if (!full) return null;
    const sr = full.sampleRate, s0 = Math.floor(from * sr), s1 = Math.min(full.length, Math.ceil(to * sr)); if (s1 <= s0) return null;
    const out = new AudioBuffer({ length: s1 - s0, numberOfChannels: full.numberOfChannels, sampleRate: sr });
    for (let c = 0; c < full.numberOfChannels; c++) out.copyToChannel(full.getChannelData(c).subarray(s0, s1), c);
    return out;
  }
}
async function mixAudio(dur, onStep) {
  const SR = 48000, off = new OfflineAudioContext(2, Math.max(1, Math.ceil(dur * SR)), SR);
  const keepCtx = audioCtx, keepIR = typeof hallIR !== 'undefined' ? hallIR : null, keepT = T; let any = false;
  const chainFor = item => { if (!HOOKS.audioChain) return null; try { const ch = HOOKS.audioChain(); ch.set(item); return ch; } catch (e) { console.warn(e); return null; } };
  const place = (buf, when, len, rate, gainOf, item) => {
    if (!buf || len <= 0) return;
    const src = off.createBufferSource(); src.buffer = buf;
    const g = off.createGain(), ch = chainFor(item);
    if (ch) { src.connect(ch.input); ch.output.connect(g); } else src.connect(g);
    g.connect(off.destination);
    if (typeof rate === 'function') { for (let l = 0; l < len; l += .02) src.playbackRate.setValueAtTime(clamp(rate(l), .0625, 16), when + l); } else src.playbackRate.value = rate || 1;
    if (typeof gainOf === 'function') { g.gain.setValueAtTime(gainOf(0), when); for (let l = .02; l < len; l += .02) g.gain.linearRampToValueAtTime(gainOf(l), when + l); } else g.gain.value = gainOf;
    src.start(when); src.stop(when + len + .02); any = true;
  };
  audioCtx = off; if (typeof hallIR !== 'undefined') hallIR = null;
  try {
    layout();
    const vMute = S.tracks.video && S.tracks.video.mute;
    for (const c of S.clips) {
      const a = assets[c.asset]; onStep && onStep();
      if (!a || a.type !== 'video' || c.freeze || c.mute || vMute || !(c.volume ?? 1)) continue;
      const len = clipLen(c);
      if (c.reverse) { const e = typeof revCache !== 'undefined' && revCache[revKey(c)]; if (e && e.audio) place(e.audio, c._s, len, c.speed || 1, c.volume ?? 1, c); continue; }
      const buf = await decodeRange(a, c.in, c.out);
      place(buf, c._s, len, isRamp(c) ? (l => speedAt(c, l)) : (c.speed || 1), c.volume ?? 1, c);
    }
    for (const x of S.audio) {
      const a = assets[x.asset]; onStep && onStep(); if (!a) continue;
      const len = audLen(x); if (len <= 0) continue;
      const buf = await decodeRange(a, x.in || 0, (x.in || 0) + len);
      place(buf, x.start, len, 1, l => { T = x.start + l; return audGain(x, l); }, x);
    }
    const lMute = S.tracks.layer && S.tracks.layer.hide;
    for (const y of S.layers || []) {
      if (y.type !== 'media' || y.mute || lMute || !(y.volume ?? 1)) continue;
      const a = assets[y.asset]; if (!a || a.type !== 'video') continue;
      const len = Math.min(y.end - y.start, ((a.duration || 0) - (y.in || 0)) / (y.speed || 1)); if (len <= 0) continue;
      const buf = await decodeRange(a, y.in || 0, (y.in || 0) + len * (y.speed || 1));
      place(buf, y.start, len, y.speed || 1, y.volume ?? 1, y);
    }
  } finally { audioCtx = keepCtx; if (typeof hallIR !== 'undefined') hallIR = keepIR; T = keepT; }
  return any ? off.startRendering() : null;
}

/* ---------------- the export ---------------- */
function busyCancel(on) {
  let b = $('#busyCancel');
  if (!b) { $('#busy').style.flexDirection = 'column'; $('#busy').style.gap = '14px'; $('#busy').insertAdjacentHTML('beforeend', '<button id="busyCancel">Cancel export</button>'); b = $('#busyCancel'); b.onclick = () => { if (xRun) { xRun.cancel = true; b.textContent = 'Stopping…'; } }; }
  b.style.display = on ? '' : 'none'; b.textContent = 'Cancel export';
}
async function exportFast() {
  const M = await mbLoad();
  stop(); const fps = +exportFps(), res = exportRes();
  xRun = { cancel: false }; const title = document.title; busyCancel(true);
  let feeds = [];
  try {
    // AI pieces and reversed clips must be ready before the first frame
    if ((S.texts.some(x => x.behind) || (S.layers || []).some(y => y.behind)) && segState !== 'ready') { busy('Loading AI cutout…'); await loadSegmenter(); }
    if ((S.layers || []).some(y => y.type === 'censor' && y.follow === 'faces') && typeof loadFaces === 'function') { busy('Loading face detection…'); await loadFaces(); }
    for (const c of S.clips.filter(c => c.reverse && !c.freeze)) {
      busy('Preparing reversed clips…'); buildReverse(c);
      for (let k = 0; k < 600; k++) { const e = revCache[revKey(c)]; if (!e || e.state !== 'building') break; await new Promise(r => setTimeout(r, 200)); }
    }
    exporting = true; resize();
    const w = W - (W % 2), h = H - (H % 2); if (w !== W || h !== H) { for (const c of [draft]) { c.width = w; c.height = h; } }
    const dur = total(), N = Math.max(1, Math.round(dur * fps)), maxEdge = Math.max(w, h);
    const bitrate = Math.round(Math.min(60e6, 12e6 * (+res / 1080) ** 2 * (fps > 30 ? 1.5 : 1)));
    busy('Getting the encoder ready…');
    const vcodec = await M.getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: w, height: h, bitrate, frameRate: fps });
    if (!vcodec) throw new Error(`this browser can't encode ${res}p video`);
    const target = new M.BufferTarget();
    const out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const vs = new M.CanvasSource(draft, { codec: vcodec, bitrate, keyFrameInterval: 2 });
    out.addVideoTrack(vs, { frameRate: fps });
    busy('Mixing the sound…');
    const mix = await mixAudio(dur);
    let as = null;
    if (mix) { const ac = await M.getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 }); if (!ac) throw new Error("this browser can't encode the sound"); as = new M.AudioBufferSource({ codec: ac, bitrate: 192000 }); out.addAudioTrack(as); }
    await out.start();
    const audioDone = as ? as.add(mix).then(() => as.close()) : Promise.resolve();
    feeds = planFeeds(fps, N);
    const t0 = performance.now(); let shown = 0;
    for (let i = 0; i < N; i++) {
      if (xRun.cancel) break;
      T = i / fps; await prepareFrame(feeds, i, maxEdge); draw();
      await vs.add(i / fps, 1 / fps);
      const now = performance.now();
      if (now - shown > 250 || i === N - 1) {
        shown = now; const p = (i + 1) / N, el = (now - t0) / 1000, left = p > .02 ? el / p - el : 0;
        const sp = (i + 1) / fps / el;
        busy(`Exporting ${res}p · ${Math.round(p * 100)}%${left > 1 ? ` · about ${left > 90 ? Math.round(left / 60) + ' min' : Math.round(left) + ' s'} left` : ''} (${sp.toFixed(1)}× real time)\nYou can switch tabs — it keeps going.${isPhoneX ? ' On iPhone keep Safari open.' : ''}`);
        document.title = `${Math.round(p * 100)}% · Exporting — PCAM`;
      }
    }
    if (xRun.cancel) { await out.cancel(); status('Export cancelled.'); return; }
    await audioDone; busy('Finishing the file…'); await out.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const name = `pcam-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}-${res}p.mp4`;
    const url = URL.createObjectURL(blob), lk = document.createElement('a'); lk.href = url; lk.download = name; lk.click();
    const secs = (performance.now() - t0) / 1000;
    status(`Exported ${res}p MP4 (${(blob.size / 1e6).toFixed(1)} MB) in ${secs < 90 ? Math.round(secs) + ' s' : Math.round(secs / 60) + ' min'} — check your Downloads.`);
    for (const f of HOOKS.exported) f(blob, name);
  } finally {
    xClip.clear(); xLay.clear();
    feeds.forEach(f => { try { f.feed && f.feed.close(); } catch (e) { } if (f.bm) f.bm.close(); }); closeInputs(); pcmFull.clear();
    xRun = null; exporting = false; T = 0; resize(); busy(false); busyCancel(false); document.title = title; renderInspectorTimes && renderInspectorTimes();
  }
}
const isPhoneX = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const exportRealtime = exportVideo;
exportVideo = async function () {
  if (!S.clips.length) return status('Nothing to export yet.');
  if (xRun) return;
  if (S.clips.some(c => !assets[c.asset] || assets[c.asset].missing)) return status('Re-import your clips first (same files) — they need relinking after a reload.');
  if (!fastOk()) { if (exportRes() === '2160') status('4K export needs Chrome, Edge or Safari 26 or newer — exporting in real time instead.'); return exportRealtime(); }
  try { await exportFast(); }
  catch (e) { console.error(e); status(`Fast export didn't work here (${e.message}) — using real-time export instead.`); return exportRealtime(); }
};
$('#bExport').onclick = () => exportVideo();
// the preview loop must not draw over frames while the export renders them
const _tickX = tick;
tick = function (now) { if (xRun) return requestAnimationFrame(tick); return _tickX(now); };

/* ================= small copies: proxies (smooth 4K editing) and cloud copies ================= */
// re-encodes a video smaller, faster than real time; audio is copied when it can be
async function transcodeSmall(a, edge, vbps, opts = {}) {
  const M = await mbLoad();
  const input = new M.Input({ formats: M.ALL_FORMATS, source: new M.BlobSource(await srcBlob(a)) });
  const vt = await input.getPrimaryVideoTrack(); if (!vt) throw new Error('no picture in this file');
  if (!(await vt.canDecode())) throw new Error("this browser can't decode this video");
  const big = Math.max(vt.displayWidth, vt.displayHeight), s = Math.min(1, edge / big);
  const target = new M.BufferTarget(), output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const conv = await M.Conversion.init({
    input, output,
    video: { width: Math.round(vt.displayWidth * s / 2) * 2, height: Math.round(vt.displayHeight * s / 2) * 2, fit: 'fill', codec: 'avc', bitrate: vbps, keyFrameInterval: opts.kfi || 2, forceTranscode: true },
    audio: opts.abps ? { bitrate: opts.abps } : undefined
  });
  if (!conv.isValid) throw new Error('cannot convert: ' + conv.discardedTracks.map(d => d.reason).join(', '));
  if (opts.onPct) conv.onProgress = p => opts.onPct(p);
  if (opts.job) opts.job.conv = conv;
  await conv.execute();
  return new Blob([target.buffer], { type: 'video/mp4' });
}
// cloud copies: the fast way when possible (no real-time playback, no tap needed on iPhone)
if (typeof makeCloudCopy === 'function') {
  const _mcc = makeCloudCopy;
  makeCloudCopy = async function (a, onPct) {
    if (a.proxyBlob && a.proxyBlob.size < a.size) return a.proxyBlob;
    if (fastOk()) try { return await transcodeSmall(a, COPY_EDGE, COPY_VBPS, { abps: COPY_ABPS, onPct }); } catch (e) { console.warn('fast cloud copy failed', e); }
    return _mcc(a, onPct);
  };
}

const PROXY_EDGE = 1280, PROXY_VBPS = 3_000_000;
const proxyOn = () => localStorage.getItem('pcam.proxy') !== '0';
const needsProxy = a => a && a.type === 'video' && !a.fromCloud && a.file && Math.max(a.w || 0, a.h || 0) > 1920;
const proxyQ = []; let proxyJob = null;
function queueProxy(a) { if (!proxyOn() || !needsProxy(a) || a.proxyUrl || proxyQ.includes(a) || (proxyJob && proxyJob.a === a)) return; proxyQ.push(a); pumpProxy(); }
async function pumpProxy() {
  if (proxyJob || !proxyQ.length) return;
  const a = proxyQ.shift(); if (a.proxyUrl || !proxyOn()) return pumpProxy();
  const job = proxyJob = { a };
  try {
    let blob = null;
    try { const rec = await mReq('readonly', s => s.get(a.id + '~proxy')); if (rec && rec.blob && rec.src === a.size) blob = rec.blob; } catch (e) { }
    if (!blob) {
      if (typeof VideoEncoder !== 'function') return;
      const label = assetName(a).slice(0, 28); let shown = 0;
      status(`Making a smooth editing copy of ${label} (4K plays slowly in a browser)…`);
      blob = await transcodeSmall(a, PROXY_EDGE, PROXY_VBPS, { kfi: .5, job, onPct: p => { const n = Date.now(); if (n - shown > 700) { shown = n; status(`Smooth editing copy of ${label}: ${Math.round(p * 100)}% — you can keep editing.`); } } });
      try { if (keepMedia()) await mReq('readwrite', s => s.put({ id: a.id + '~proxy', name: 'proxy · ' + a.name, size: blob.size, src: a.size, type: 'proxy', blob })); } catch (e) { console.warn('proxy not kept', e); }
      status(`${label} now plays smoothly — editing uses a light copy, export uses the full-quality original.`);
    }
    if (proxyOn()) await useProxy(a, blob);
  } catch (e) { console.warn('proxy failed', a.name, e); if (!job.cancelled) status(`Couldn't make a smooth editing copy of ${a.name} (${e.message}) — it still works, just slower.`); }
  finally { proxyJob = null; pumpProxy(); }
}
// swap the editing <video> to a different file, keeping the place
async function swapEl(a, url) {
  const old = a.el, t = old ? old.currentTime : 0;
  const v = document.createElement('video'); v.preload = 'auto'; v.playsInline = true; v.setAttribute('playsinline', ''); v.src = url;
  await new Promise((res, rej) => { v.addEventListener('loadeddata', res, { once: true }); v.addEventListener('error', () => rej(new Error('cannot play the copy')), { once: true }); setTimeout(res, 8000); });
  if (!v.videoWidth) throw new Error('the copy has no picture');
  v.addEventListener('seeked', () => { if (!playing) draw(); });
  const wasPlaying = playing; if (wasPlaying) stop();
  if (old) { old.pause(); try { a.gain && a.gain.disconnect(); } catch (e) { } }
  a.node = a.gain = a.chain = null;
  if (!a.srcW && !a.proxyUrl) { a.srcW = a.w; a.srcH = a.h; } // remember the original's size (the light copy is smaller)
  a.el = v; a.w = v.videoWidth; a.h = v.videoHeight; a.url = url; v.currentTime = t;
  if (audioCtx) ensureAudio(a);
  activeClip = null; if (wasPlaying) play(); else draw();
  renderBin();
}
async function useProxy(a, blob) {
  if (!a.origUrl) a.origUrl = a.url;
  a.proxyBlob = blob; const url = URL.createObjectURL(blob);
  try { await swapEl(a, url); a.proxyUrl = url; } catch (e) { URL.revokeObjectURL(url); a.url = a.origUrl; throw e; }
}
async function dropProxy(a) {
  if (!a.proxyUrl) return; const u = a.proxyUrl; a.proxyUrl = null;
  await swapEl(a, a.origUrl).catch(e => console.warn(e)); URL.revokeObjectURL(u);
}
function setProxies(on) {
  localStorage.setItem('pcam.proxy', on ? '1' : '0');
  if (!on) { proxyQ.length = 0; if (proxyJob && proxyJob.conv) { proxyJob.cancelled = true; proxyJob.conv.cancel().catch(() => { }); } Object.values(assets).forEach(a => dropProxy(a)); }
  else Object.values(assets).forEach(queueProxy);
  return on ? 'Smooth editing copies on: 4K clips edit with a light copy, export uses the originals.' : 'Smooth editing copies off: editing uses the original files.';
}
const _readyProxy = ready;
ready = function (a, autoAdd) { const r = _readyProxy(a, autoAdd); if (needsProxy(a) && !a.proxyUrl) setTimeout(() => queueProxy(a), 1500); return r; };
// the switch, under Export
const _riProxy = renderInspector;
renderInspector = function () {
  _riProxy();
  const ex = $('#exRes'); if (!ex || $('#proxyOn')) return;
  const row = ex.closest('.row'); if (!row) return;
  const n = Object.values(assets).filter(a => a.proxyUrl).length;
  row.insertAdjacentHTML('afterend', `<label class="chk" style="display:block;margin:6px 0"><input type="checkbox" id="proxyOn" ${proxyOn() ? 'checked' : ''}> Smooth 4K editing (light copies${n ? ` · ${n} ready` : ''})</label>`);
  $('#proxyOn').onchange = e => status(setProxies(e.target.checked));
};
