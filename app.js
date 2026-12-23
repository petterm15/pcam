/* PCAM — browser video editor with live raw-vs-draft preview,
   text-behind-subject (AI person cutout), looks, silence cutting, notes, export. */
'use strict';
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// show unexpected errors on screen (phones have no console) so they can be reported
addEventListener('error', e => { const el = document.getElementById('status'); if (el && e.message) el.textContent = '⚠ ' + e.message + (e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : ''); });
addEventListener('unhandledrejection', e => { const el = document.getElementById('status'); if (el) el.textContent = '⚠ ' + ((e.reason && e.reason.message) || e.reason); });
const fmt = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0'); };

/* ---------------- presets (taken from the reference videos) ---------------- */
const TEXT_PRESETS = {
  'Caption':        { font: 'Inter', weight: 800, size: 64, color: '#ffffff', stroke: 6, strokeColor: '#000000', shadow: 8, y: .72, anim: 'pop', bg: 'none' },
  'Word pop':       { font: 'Inter', weight: 900, size: 78, color: '#ffffff', stroke: 7, strokeColor: '#000000', shadow: 10, y: .70, anim: 'words', hl: '#ffd23d', bg: 'none' },
  'Title box':      { font: 'Inter', weight: 600, size: 58, color: '#111111', bg: 'box', boxColor: '#ffffff', stroke: 0, shadow: 0, y: .12, anim: 'none' },
  'Yellow italic':  { font: 'Inter', weight: 800, size: 54, color: '#ffe98a', italic: true, stroke: 0, shadow: 6, y: .2, anim: 'fade', bg: 'none' },
  'Editorial serif':{ font: 'Playfair Display', weight: 900, size: 150, color: '#e9c98b', italic: true, stroke: 0, shadow: 18, y: .62, anim: 'pop', bg: 'none' },
  'Serif headline': { font: 'Instrument Serif', weight: 400, size: 120, color: '#ffffff', italic: true, shadow: 12, y: .2, anim: 'fade', bg: 'none', stroke: 0 },
  'Behind subject': { font: 'Anton', weight: 400, size: 300, color: '#ffffff', opacity: .95, behind: true, y: .3, anim: 'fade', bg: 'none', stroke: 0, shadow: 0, spacing: 4 },
  'Location tag':   { font: 'JetBrains Mono', weight: 400, size: 30, color: '#ffffff', spacing: 4, y: .86, x: .08, align: 'left', anim: 'type', bg: 'none', stroke: 0, shadow: 4 },
  'VHS stamp':      { font: 'VT323', weight: 400, size: 70, color: '#f3f3e8', shadow: 6, glow: true, y: .84, x: .92, align: 'right', anim: 'none', bg: 'none', stroke: 0 },
};
const TEXT_DEFAULT = { text: 'Your text', x: .5, y: .5, size: 80, font: 'Inter', weight: 800, color: '#ffffff', italic: false, align: 'center',
  bg: 'none', boxColor: '#ffffff', stroke: 0, strokeColor: '#000000', shadow: 0, glow: false, opacity: 1, blur: 0, spacing: 0, rot: 0,
  behind: false, anim: 'pop', hl: '#ffd23d', wrap: .86 };
const LOOKS = {
  none:   { label: 'None', filter: 'none' },
  warm:   { label: 'Warm film', filter: 'contrast(1.05) saturate(1.15) sepia(.18)' },
  night:  { label: 'Tokyo night', filter: 'contrast(1.18) saturate(1.4) brightness(.95)', tint: ['rgba(0,90,110,.18)', 'soft-light'] },
  red:    { label: 'Red wash', filter: 'saturate(1.2) contrast(1.05)', tint: ['rgba(255,60,25,.6)', 'overlay'] },
  mono:   { label: 'B&W', filter: 'grayscale(1) contrast(1.25)' },
  faded:  { label: 'Faded', filter: 'contrast(.88) brightness(1.08) saturate(.78)' },
  vhs:    { label: 'VHS / camcorder', filter: 'saturate(1.45) contrast(1.12) blur(.7px)', vhs: true },
  punchy: { label: 'Punchy', filter: 'contrast(1.2) saturate(1.3)' },
};
const TRANSITIONS = { cut: 'Cut', flash: 'Flash', fade: 'Fade from black', dipw: 'Dip from white', zoom: 'Zoom punch', zoomout: 'Zoom out', whip: 'Whip blur', slidel: 'Slide left', slideu: 'Slide up', spin: 'Spin', glitch: 'Glitch' };
const OUTROS = { none: 'None', fade: 'Fade to black', dipw: 'Dip to white', flash: 'Flash', zoom: 'Zoom in', glitch: 'Glitch' };
const FITS = { cover: 'Fill (crop)', fit: 'Fit (black bars)', blur: 'Fit + blurred background' };
// everything "Copy attributes" carries from one clip to another (Premiere's paste attributes)
const ATTR_KEYS = ['look', 'bright', 'contrast', 'sat', 'temp', 'tint', 'hue', 'fade', 'blurAmt', 'rgb', 'shake', 'flipX', 'flipY', 'rotate', 'fit', 'zoom', 'zoomEnd', 'panX', 'panY', 'kenburns', 'transition', 'outro', 'speed', 'ramp', 'volume', 'mute', 'kf'];
const COLOR_KEYS = ['bright', 'contrast', 'sat', 'temp', 'tint', 'hue', 'fade'];
const ANIMS = { none: 'None', fade: 'Fade', pop: 'Pop', slide: 'Slide up', type: 'Typewriter', words: 'Word by word', karaoke: 'Karaoke highlight' };
const CAP_STYLE_KEYS = ['font', 'size', 'weight', 'color', 'hl', 'stroke', 'strokeColor', 'shadow', 'italic', 'bg', 'boxColor', 'x', 'y', 'anim', 'spacing', 'opacity', 'behind', 'blur', 'glow', 'wrap', 'align'];
const CAP_DEFAULT = { preset: 'Word pop', maxWords: 3, upper: false, model: 'onnx-community/whisper-base_timestamped', lang: 'auto' };
const FONTS = ['Inter', 'Anton', 'Bebas Neue', 'Playfair Display', 'Instrument Serif', 'JetBrains Mono', 'VT323'];
const ASPECTS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350] };

/* ---------------- state ---------------- */
let S = { aspect: '9:16', clips: [], texts: [], audio: [], layers: [], markers: [], tracks: {}, ripple: false, notes: [], fx: { grain: 0, vignette: 0, letterbox: 0 }, cap: null, capSrc: {} };
const assets = {};            // id -> {id,name,size,type,url,el,duration,w,h,thumb}
let sel = null;               // {kind:'clip'|'text'|'aud'|'layer', id}
let multi = [];               // extra selected items (shift-click) [{kind,id}]
// extension points used by layers.js / grade.js / extras.js
const HOOKS = { exported: [], filter: [], source: [], frame: [], frameEnd: [], text: [], layers: [], afterFx: [], afterDraw: [], tick: [], stop: [], timeline: [], audioChain: null, clipAudio: [] };
let T = 0, playing = false, activeClip = null;
const undoStack = [], redoStack = [];
let lastSnap = 0;

function snap(force) {
  ripplePrepare();
  const now = performance.now();
  if (!force && now - lastSnap < 700) return;
  lastSnap = now;
  undoStack.push(JSON.stringify(S)); if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
}
function undo() { rippleOld = null; if (!undoStack.length) return; redoStack.push(JSON.stringify(S)); S = JSON.parse(undoStack.pop()); afterLoad(); }
function redo() { rippleOld = null; if (!redoStack.length) return; undoStack.push(JSON.stringify(S)); S = JSON.parse(redoStack.pop()); afterLoad(); }
function afterLoad() { rippleOld = null; $('#rippleOn').checked = !!S.ripple; S.layers = S.layers || []; S.markers = S.markers || []; S.tracks = S.tracks || {}; multi = []; if (sel && !findSel()) sel = null; $('#aspect').value = S.aspect; resize(); renderAll(); }
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const meta = Object.values(assets).map(a => ({ id: a.id, name: a.name, size: a.size, type: a.type, duration: a.duration, cloud: a.cloud, cloudKind: a.cloudKind, cloudSize: a.cloudSize }));
    localStorage.setItem('clipdraft.project', JSON.stringify({ S, meta }));
  }, 300);
}

/* ---------------- timeline math ---------------- */
/* speed ramps: a speed multiplier curve over the clip (source progress 0..1 -> multiplier) */
const RAMPS = { none: 'None', montage: 'Montage (fast · slow · fast)', hero: 'Hero moment (slow middle)', bullet: 'Bullet time', flashin: 'Flash in (fast → normal)', flashout: 'Flash out (normal → fast)', rampup: 'Speed up', rampdown: 'Slow down' };
const RAMP_PTS = {
  montage: [[0, 2.5], [.33, 2.5], [.43, .45], [.6, .45], [.7, 2.5], [1, 2.5]], hero: [[0, 1], [.38, 1], [.45, .25], [.65, .25], [.72, 1], [1, 1]],
  bullet: [[0, 1.6], [.38, 1.6], [.45, .12], [.6, .12], [.67, 1.6], [1, 1.6]], flashin: [[0, 4], [.3, 4], [.42, 1], [1, 1]],
  flashout: [[0, 1], [.58, 1], [.7, 4], [1, 4]], rampup: [[0, .5], [1, 3]], rampdown: [[0, 3], [1, .5]],
};
function rampMul(r, p) { const pts = RAMP_PTS[r]; if (!pts) return 1; for (let i = 0; i < pts.length - 1; i++) if (p <= pts[i + 1][0]) { const q = (p - pts[i][0]) / (pts[i + 1][0] - pts[i][0] || 1); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * q; } return pts[pts.length - 1][1]; }
const isRamp = c => !!(c.ramp && c.ramp !== 'none' && !c.freeze && !c.reverse && RAMP_PTS[c.ramp]);
const RN = 200, rampCache = new Map();
function rampTable(c) {
  const key = c.ramp + '|' + c.in + '|' + c.out + '|' + (c.speed || 1); let tl = rampCache.get(key); if (tl) return tl;
  tl = new Float64Array(RN + 1); const span = c.out - c.in, sp = c.speed || 1;
  for (let i = 1; i <= RN; i++) tl[i] = tl[i - 1] + (span / RN) / (sp * rampMul(c.ramp, (i - .5) / RN));
  if (rampCache.size > 300) rampCache.clear(); rampCache.set(key, tl); return tl;
}
const clipLen = c => c.freeze ? (c.hold || 1.5) : isRamp(c) ? rampTable(c)[RN] : (c.out - c.in) / (c.speed || 1);
// timeline-local time -> source time, and back
function srcAt(c, local) {
  if (c.freeze) return c.in;
  if (c.reverse) return c.out - local * (c.speed || 1);
  if (!isRamp(c)) return c.in + local * (c.speed || 1);
  const tl = rampTable(c); let lo = 0, hi = RN;
  if (local >= tl[RN]) return c.out;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tl[m] <= local) lo = m; else hi = m; }
  const f = (local - tl[lo]) / (tl[lo + 1] - tl[lo] || 1);
  return c.in + (c.out - c.in) * (lo + f) / RN;
}
function tlAt(c, src) {
  if (c.freeze) return 0;
  if (c.reverse) return (c.out - src) / (c.speed || 1);
  if (!isRamp(c)) return (src - c.in) / (c.speed || 1);
  const tl = rampTable(c), x = clamp((src - c.in) / (c.out - c.in || 1), 0, 1) * RN, i = Math.min(RN - 1, Math.floor(x));
  return tl[i] + (tl[i + 1] - tl[i]) * (x - i);
}
function speedAt(c, local) { if (!isRamp(c)) return c.speed || 1; return (c.speed || 1) * rampMul(c.ramp, (srcAt(c, local) - c.in) / (c.out - c.in || 1)); }

/* keyframes: obj.kf = { prop: [[localTime, value], ...] } */
const KF_PROPS = { clip: ['zoom', 'panX', 'panY', 'rotate', 'bright', 'contrast', 'sat', 'temp', 'tint', 'hue', 'fade', 'blurAmt', 'rgb', 'shake'], text: ['x', 'y', 'size', 'opacity', 'rot', 'blur', 'spacing'], layer: ['x', 'y', 'scale', 'rot', 'opacity', 'radius', 'feather', 'w', 'h', 'blurAmt'] };
function itemLocal(o, kind) { if (kind === 'clip') { layout(); return T - (o._s || 0); } return T - (o.start || 0); }
function kfEval(o, local) {
  if (!o || !o.kf) return o; const r = { ...o };
  for (const k in o.kf) {
    const ks = o.kf[k]; if (!ks || !ks.length) continue;
    if (local <= ks[0][0]) r[k] = ks[0][1]; else if (local >= ks[ks.length - 1][0]) r[k] = ks[ks.length - 1][1];
    else for (let i = 0; i < ks.length - 1; i++) if (local < ks[i + 1][0]) { const p = (local - ks[i][0]) / (ks[i + 1][0] - ks[i][0]); r[k] = ks[i][1] + (ks[i + 1][1] - ks[i][1]) * (o.kfLin && o.kfLin[k] ? p : ease(p)); break; }
  }
  return r;
}
function kfSet(o, kind, k, v) {
  if (!o || !o.kf || !o.kf[k] || !o.kf[k].length) return false;
  const t = +itemLocal(o, kind).toFixed(3), ks = o.kf[k], i = ks.findIndex(x => Math.abs(x[0] - t) < 1 / 50);
  if (i >= 0) ks[i][1] = v; else { ks.push([t, v]); ks.sort((a, b) => a[0] - b[0]); }
  return true;
}
const KF_DEFAULT = { zoom: 1, scale: .4, opacity: 1, size: 80 };
function kfToggle(o, kind, k) {
  o.kf = o.kf || {}; const t = +itemLocal(o, kind).toFixed(3);
  const cur = kfEval(o, t)[k] ?? KF_DEFAULT[k] ?? 0;
  const ks = o.kf[k] = o.kf[k] || []; const i = ks.findIndex(x => Math.abs(x[0] - t) < 1 / 50);
  if (i >= 0) ks.splice(i, 1); else { ks.push([t, +cur]); ks.sort((a, b) => a[0] - b[0]); }
  if (!ks.length) delete o.kf[k];
  if (kind === 'clip' && k === 'zoom') o.zoomEnd = null;
}

/* ripple: when clips change length / get deleted, move text, audio, layers and markers with them */
let rippleOld = null;
function ripplePrepare() { if (rippleOld || !S.ripple) return; layout(); rippleOld = { clips: S.clips.map(c => ({ ...c })), end: layout() }; }
function rippleApply() {
  const old = rippleOld; rippleOld = null; if (!old || !S.ripple) return;
  const newEnd = layout(), byId = {}; S.clips.forEach(c => byId[c.id] = c);
  const changed = old.clips.length !== S.clips.length || old.clips.some(o => { const c = byId[o.id]; return !c || Math.abs(c._s - o._s) > 1e-6 || Math.abs(c._e - o._e) > 1e-6; });
  if (!changed) return;
  const map = t => {
    const oi = old.clips.findIndex(o => t >= o._s - 1e-6 && t < o._e - 1e-6);
    if (oi < 0) return t >= old.end - 1e-6 ? t + (newEnd - old.end) : t;
    const o = old.clips[oi], src = srcAt(o, t - o._s);
    const cands = S.clips.filter(c => c.asset === o.asset && !c.freeze === !o.freeze && src >= Math.min(c.in, c.out) - 1e-6 && src <= Math.max(c.in, c.out) + 1e-6);
    const hit = cands.find(c => c.id === o.id) || cands[0];
    if (hit) return hit._s + clamp(tlAt(hit, src), 0, clipLen(hit));
    const same = byId[o.id]; if (same) return src < same.in ? same._s : same._e;
    for (let i = oi + 1; i < old.clips.length; i++) { const n = byId[old.clips[i].id]; if (n) return n._s; }
    return newEnd;
  };
  for (const L of S.texts) { if (L.auto) continue; const d = L.end - L.start; L.start = map(L.start); L.end = L.start + d; }
  for (const x of S.audio) x.start = map(x.start);
  for (const y of S.layers) { const d = y.end - y.start; y.start = map(y.start); y.end = y.start + d; }
  for (const m of S.markers) m.t = map(m.t);
  for (const n of S.notes) n.t = map(n.t);
  if (S.texts.some(x => x.auto)) rebuildCaptions();
}
const audLen = x => x.out - x.in;
// names: a timeline item's own name, else the file's nickname, else the file name
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function assetName(a) { return (a && S.names && S.names[a.id]) || (a && a.name) || '?'; }
function itemName(o) { return o.name || assetName(assets[o.asset]); }
function layout() { let t = 0; for (const c of S.clips) { c._s = t; t += clipLen(c); c._e = t; } return t; }
function total() { return Math.max(layout(), ...S.texts.map(x => x.end), ...S.audio.map(x => x.start + audLen(x)), ...(S.layers || []).map(x => x.end), 0); }
function clipAt(t) { layout(); return S.clips.find(c => t >= c._s && t < c._e) || (t >= total() - 1e-3 ? S.clips[S.clips.length - 1] : null); }
const listOf = k => k === 'clip' ? S.clips : k === 'aud' ? S.audio : k === 'layer' ? S.layers : S.texts;
function findSel() { if (!sel) return null; return listOf(sel.kind).find(x => x.id === sel.id); }

/* ---------------- canvases ---------------- */
const draft = $('#draft'), raw = $('#raw');
const dctx = draft.getContext('2d'), rctx = raw.getContext('2d');
const frameC = document.createElement('canvas'), fctx = frameC.getContext('2d');
const personC = document.createElement('canvas'), pctx = personC.getContext('2d');
const segC = document.createElement('canvas'), sctx = segC.getContext('2d', { willReadFrequently: true });
const maskC = document.createElement('canvas'), mctx = maskC.getContext('2d');
let W = 540, H = 960, quality = .5, exporting = false;
function resize() {
  const [w, h] = ASPECTS[S.aspect]; const q = exporting ? +exportRes() / 1080 : quality;
  W = Math.round(w * q / 2) * 2; H = Math.round(h * q / 2) * 2;
  for (const c of [draft, frameC, personC]) { c.width = W; c.height = H; }
  raw.width = Math.round(W * .6); raw.height = Math.round(H * .6);
  const sw = 256; segC.width = sw; segC.height = Math.round(sw * H / W); maskC.width = segC.width; maskC.height = segC.height;
  draw();
}

/* ---------------- AI subject cutout (MediaPipe) ---------------- */
let segmenter = null, segState = 'idle', maskReady = false, layerPass = 'front'; // layerPass: which layers drawLayers paints (behind-subject ones go first)
async function loadSegmenter() {
  if (segState !== 'idle') return; segState = 'loading'; status('Loading AI subject cutout…');
  try {
    const v = '0.10.14';
    const mp = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/vision_bundle.mjs`);
    const files = await mp.FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/wasm`);
    segmenter = await mp.ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite', delegate: 'GPU' },
      runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false });
    segState = 'ready'; status('AI subject cutout ready — text can now sit behind people.'); draw();
  } catch (e) { console.error(e); segState = 'error'; status('Could not load AI cutout (needs internet): ' + e.message); }
}
let segTs = 0;
function runSegmentation() {
  if (segState !== 'ready') { loadSegmenter(); maskReady = false; return; }
  sctx.drawImage(frameC, 0, 0, segC.width, segC.height);
  segTs = Math.max(segTs + 1, Math.round(performance.now()));
  try {
    segmenter.segmentForVideo(segC, segTs, res => {
      const ms = res.confidenceMasks; if (!ms || !ms.length) return;
      const a = ms[0].getAsFloat32Array(), inv = ms.length > 1;
      const img = mctx.createImageData(maskC.width, maskC.height), d = img.data;
      for (let i = 0; i < a.length; i++) {
        let p = inv ? 1 - a[i] : a[i];
        p = clamp((p - .35) / .3, 0, 1);
        d[i * 4 + 3] = p * 255;
      }
      mctx.putImageData(img, 0, 0); maskReady = true;
    });
  } catch (e) { console.warn(e); maskReady = false; }
}

/* ---------------- rendering ---------------- */
const grainTiles = [];
for (let k = 0; k < 4; k++) {
  const g = document.createElement('canvas'); g.width = g.height = 200; const x = g.getContext('2d'); const im = x.createImageData(200, 200);
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
  x.putImageData(im, 0, 0); grainTiles.push(g);
}
let frameZoomMul = 1;
const ease = p => p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
const easeOut = p => 1 - (1 - p) ** 3;
function coverDraw(ctx, src, sw, sh, w, h, c, progress, mode) {
  const L = c._local || 0, k = w / 1080;
  const rot = (((c.rotate || 0) % 360) + 360) % 360, quarter = Math.round(rot / 90) % 2 === 1;
  const ew = quarter ? sh : sw, eh = quarter ? sw : sh;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  let z = (c.zoom || 1);
  if (c.zoomEnd != null && c.zoomEnd !== '' && +c.zoomEnd !== z) z = z + (+c.zoomEnd - z) * ease(clamp(progress, 0, 1));
  if (c.kenburns) z *= 1 + .1 * progress;
  z *= frameZoomMul;
  if (c.transition === 'zoom' && L < .35) z *= 1 + .25 * (1 - L / .35) ** 2;
  if (c.transition === 'zoomout' && L < .35) z *= .7 + .3 * easeOut(L / .35);
  if (c.transition === 'spin' && L < .4) z *= .6 + .4 * easeOut(L / .4);
  const len = clipLen(c), outT = len - L;
  if (c.outro === 'zoom' && outT < .35) z *= 1 + .35 * (1 - outT / .35) ** 2;
  const s = (mode === 'fit' ? Math.min : Math.max)(w / ew, h / eh) * z;
  const dw = ew * s, dh = eh * s;
  let cx = w / 2 + (c.panX || 0) * Math.abs(dw - w) / 2, cy = h / 2 + (c.panY || 0) * Math.abs(dh - h) / 2;
  let ang = rot;
  if (c.shake) { const amp = c.shake * 28 * k; cx += (Math.sin(L * 41) + Math.sin(L * 97) * .6) * amp; cy += (Math.cos(L * 53) + Math.sin(L * 71) * .6) * amp; ang += Math.sin(L * 33) * c.shake * 1.2; }
  if (c.transition === 'slidel' && L < .3) cx += w * (1 - easeOut(L / .3));
  if (c.transition === 'slideu' && L < .3) cy += h * (1 - easeOut(L / .3));
  if (c.transition === 'spin' && L < .4) ang += -180 * (1 - easeOut(L / .4));
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang * Math.PI / 180); ctx.scale(c.flipX ? -1 : 1, c.flipY ? -1 : 1);
  ctx.drawImage(src, -sw * s / 2, -sh * s / 2, sw * s, sh * s);
  ctx.restore();
}
// RGB split / glitch: separate red from green+blue and offset them
const rgbA = document.createElement('canvas'), rgbB = document.createElement('canvas');
function rgbSplit(amount, glitchy) {
  if (amount <= 0) return;
  for (const [cv, col] of [[rgbA, '#f00'], [rgbB, '#0ff']]) {
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const x = cv.getContext('2d'); x.globalCompositeOperation = 'source-over'; x.drawImage(frameC, 0, 0);
    x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over';
  }
  const d = amount * 18 * W / 1080;
  fctx.fillStyle = '#000'; fctx.fillRect(0, 0, W, H);
  fctx.drawImage(rgbA, d, 0); fctx.globalCompositeOperation = 'lighter'; fctx.drawImage(rgbB, -d, 0); fctx.globalCompositeOperation = 'source-over';
  if (glitchy) for (let i = 0; i < 6; i++) { const y = Math.random() * H, hh = H * (.02 + Math.random() * .06), off = (Math.random() - .5) * d * 6; fctx.drawImage(frameC, 0, y, W, hh, off, y, W, hh); }
}
function drawFrame(t) {
  const c = clipAt(t);
  fctx.save(); fctx.fillStyle = '#000'; fctx.fillRect(0, 0, W, H);
  if (c && !(S.tracks.video && S.tracks.video.hide)) {
    const a = assets[c.asset];
    c._local = t - c._s;
    const C = kfEval(c, c._local); if (c.kf && c.kf.zoom) C.zoomEnd = null;
    let src = a && a.el, sw = a && a.w, sh = a && a.h;
    for (const f of HOOKS.source) { const r = f(c, a); if (r) { src = r; sw = r.width; sh = r.height; } }
    if (a && src && (a.type === 'image' || src !== a.el || a.el.readyState >= 2)) {
      const look = LOOKS[C.look || 'none'], len = clipLen(c), L = c._local, outT = len - L;
      let f = look.filter !== 'none' ? look.filter : '';
      if (C.transition === 'whip' && L < .25) f += ` blur(${(1 - L / .25) * 14 * W / 1080}px)`;
      if (C.bright) f += ` brightness(${1 + C.bright})`;
      if (C.contrast) f += ` contrast(${1 + C.contrast})`;
      if (C.sat) f += ` saturate(${1 + C.sat})`;
      if (C.hue) f += ` hue-rotate(${C.hue}deg)`;
      if (C.blurAmt) f += ` blur(${C.blurAmt * W / 1080}px)`;
      for (const h of HOOKS.filter) f += h(C) || '';
      const prog = len ? L / len : 0, mode = C.fit || 'cover';
      if (mode === 'blur') { fctx.filter = (f + ` blur(${40 * W / 1080}px) brightness(.7)`).trim(); coverDraw(fctx, src, sw, sh, W, H, { ...C, zoom: 1.15, zoomEnd: null, transition: 'cut', outro: 'none', shake: 0 }, prog, 'cover'); }
      fctx.filter = f.trim() || 'none';
      coverDraw(fctx, src, sw, sh, W, H, C, prog, mode === 'cover' ? 'cover' : 'fit');
      fctx.filter = 'none';
      if (look.tint) { fctx.globalCompositeOperation = look.tint[1]; fctx.fillStyle = look.tint[0]; fctx.fillRect(0, 0, W, H); fctx.globalCompositeOperation = 'source-over'; }
      if (C.temp) { fctx.globalCompositeOperation = 'soft-light'; fctx.fillStyle = C.temp > 0 ? `rgba(255,140,0,${C.temp * .55})` : `rgba(0,110,255,${-C.temp * .55})`; fctx.fillRect(0, 0, W, H); fctx.globalCompositeOperation = 'source-over'; }
      if (C.tint) { fctx.globalCompositeOperation = 'soft-light'; fctx.fillStyle = C.tint > 0 ? `rgba(255,0,200,${C.tint * .45})` : `rgba(0,255,90,${-C.tint * .45})`; fctx.fillRect(0, 0, W, H); fctx.globalCompositeOperation = 'source-over'; }
      if (C.fade) { fctx.globalCompositeOperation = 'screen'; fctx.fillStyle = `rgba(90,90,90,${C.fade})`; fctx.fillRect(0, 0, W, H); fctx.globalCompositeOperation = 'source-over'; }
      for (const f of HOOKS.frame) f(c, C, a, L);
      if (look.vhs) {
        fctx.globalAlpha = .18; fctx.fillStyle = '#000';
        for (let y = 0; y < H; y += Math.max(2, H / 360)) fctx.fillRect(0, y, W, Math.max(1, H / 900));
        fctx.globalAlpha = .08; fctx.drawImage(grainTiles[(Math.random() * 4) | 0], 0, 0, W, H); fctx.globalAlpha = 1;
      }
      let split = C.rgb || 0, glitchy = false;
      if (C.transition === 'glitch' && L < .3) { split = Math.max(split, 1.5 * (1 - L / .3)); glitchy = true; }
      if (C.outro === 'glitch' && outT < .3) { split = Math.max(split, 1.5 * (1 - outT / .3)); glitchy = true; }
      rgbSplit(split, glitchy);
      // transitions (incoming)
      if (C.transition === 'flash' && L < .3) { fctx.fillStyle = `rgba(255,255,255,${1 - L / .3})`; fctx.fillRect(0, 0, W, H); }
      if (C.transition === 'fade' && L < .5) { fctx.fillStyle = `rgba(0,0,0,${1 - L / .5})`; fctx.fillRect(0, 0, W, H); }
      if (C.transition === 'dipw' && L < .4) { fctx.fillStyle = `rgba(255,255,255,${1 - L / .4})`; fctx.fillRect(0, 0, W, H); }
      // outros (end of clip)
      if (C.outro === 'fade' && outT < .5) { fctx.fillStyle = `rgba(0,0,0,${1 - outT / .5})`; fctx.fillRect(0, 0, W, H); }
      if (C.outro === 'dipw' && outT < .4) { fctx.fillStyle = `rgba(255,255,255,${1 - outT / .4})`; fctx.fillRect(0, 0, W, H); }
      if (C.outro === 'flash' && outT < .2) { fctx.fillStyle = `rgba(255,255,255,${1 - outT / .2})`; fctx.fillRect(0, 0, W, H); }
      for (const f of HOOKS.frameEnd) f(c, C, a, L);
    }
  }
  fctx.restore();
  return c;
}
const textBoxes = {};
function drawText(ctx, L, t) {
  const real = t - L.start, dur = L.end - L.start; if (real < 0 || real > dur) return;
  // when paused, show the finished look (no half-faded in/out) so editing is easy
  const local = (playing || exporting || L.anim === 'words') ? real : Math.min(Math.max(real, .6), dur - .3 > .6 ? dur - .3 : .6);
  const k = W / 1080; let alpha = L.opacity ?? 1, sc = 1, dy = 0;
  const inA = Math.min(1, local / .25), outA = Math.min(1, (dur - local) / .2);
  if (L.anim === 'fade') alpha *= Math.min(inA, outA);
  if (L.anim === 'pop') { const p = Math.min(1, local / .18); sc = .6 + .4 * (1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2); }
  if (L.anim === 'slide') { const p = Math.min(1, local / .3); dy = (1 - (1 - (1 - p) ** 3)) * 40 * k; alpha *= Math.min(inA, outA); }
  let text = L.text || '';
  if (L.anim === 'type' && (playing || exporting)) text = text.slice(0, Math.floor(local * 28));
  const size = L.size * k;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.font = `${L.italic ? 'italic ' : ''}${L.weight} ${size}px "${L.font}"`;
  ctx.letterSpacing = (L.spacing || 0) * k + 'px';
  ctx.textBaseline = 'alphabetic';
  if (L.blur) ctx.filter = `blur(${L.blur * k}px)`;
  // word layout with wrap
  const maxW = (L.wrap || .86) * W, lineH = size * 1.12;
  const lines = [];
  for (const para of text.split('\n')) {
    let cur = [], cw = 0;
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const ww = ctx.measureText(w).width, sp = ctx.measureText(' ').width;
      if (cur.length && cw + sp + ww > maxW) { lines.push({ words: cur, w: cw }); cur = []; cw = 0; }
      cw += (cur.length ? sp : 0) + ww; cur.push({ w, ww });
    }
    lines.push({ words: cur, w: cw });
  }
  const totalWords = lines.reduce((n, l) => n + l.words.length, 0);
  const cx = L.x * W, cy = L.y * H + dy, blockH = lines.length * lineH;
  ctx.translate(cx, cy); ctx.rotate((L.rot || 0) * Math.PI / 180); ctx.scale(sc, sc);
  const spW = ctx.measureText(' ').width;
  let wi = 0; const per = totalWords ? dur * .85 / totalWords : 1; let curWord = Math.floor(local / per);
  const timed = L.words && L.words.length === totalWords;
  if (timed) { curWord = -1; L.words.forEach((w, i) => { if (real >= w.s) curWord = i; }); if (L.anim === 'words' && curWord < 0) curWord = 0; }
  let bx0 = 1e9, bx1 = -1e9;
  lines.forEach((ln, li) => {
    const y = -blockH / 2 + li * lineH + size * .85;
    let x = L.align === 'left' ? 0 : L.align === 'right' ? -ln.w : -ln.w / 2;
    bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x + ln.w);
    if (L.bg === 'box' && ln.words.length) {
      const p = size * .28; ctx.fillStyle = L.boxColor; ctx.beginPath();
      ctx.roundRect(x - p, y - size * .88, ln.w + 2 * p, size * 1.14, size * .18); ctx.fill();
    }
    for (const w of ln.words) {
      if (L.anim === 'words' && wi > curWord) { wi++; continue; }
      const isCur = (L.anim === 'words' || L.anim === 'karaoke') && wi === curWord;
      if (L.shadow) { ctx.shadowColor = L.glow ? L.color : 'rgba(0,0,0,.6)'; ctx.shadowBlur = L.shadow * k; ctx.shadowOffsetY = L.glow ? 0 : L.shadow * k * .3; }
      if (L.stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = L.stroke * 2 * k; ctx.strokeStyle = L.strokeColor; ctx.strokeText(w.w, x, y); }
      ctx.fillStyle = isCur ? (L.hl || '#ffd23d') : L.color; ctx.fillText(w.w, x, y);
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      x += w.ww + spW; wi++;
    }
  });
  ctx.restore();
  textBoxes[L.id] = { x: cx + bx0 * sc, y: cy - blockH / 2 * sc, w: (bx1 - bx0) * sc, h: blockH * sc };
}
function drawFx(ctx) {
  const fx = S.fx;
  if (fx.grain > 0) { ctx.globalAlpha = fx.grain * .25; ctx.globalCompositeOperation = 'overlay'; ctx.drawImage(grainTiles[(Math.random() * 4) | 0], 0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; }
  if (fx.vignette > 0) { const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .3, W / 2, H / 2, Math.hypot(W, H) / 2); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${fx.vignette})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  if (fx.letterbox > 0) { const b = H * fx.letterbox * .12; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, b); ctx.fillRect(0, H - b, W, b); }
}
function draw() {
  const c = drawFrame(T);
  const vis = (S.tracks.text && S.tracks.text.hide) ? [] : S.texts.filter(x => T >= x.start && T <= x.end).map(x => { let L = kfEval(x, T - x.start); for (const f of HOOKS.text) L = f(L) || L; return L; });
  const behind = vis.filter(x => x.behind), front = vis.filter(x => !x.behind);
  dctx.clearRect(0, 0, W, H);
  dctx.drawImage(frameC, 0, 0);
  for (const k in textBoxes) delete textBoxes[k];
  const layersOn = !(S.tracks.layer && S.tracks.layer.hide);
  const behindLayers = layersOn && (S.layers || []).some(y => y.behind && T >= y.start && T < y.end);
  if (behind.length || behindLayers) {
    if (behindLayers) { layerPass = 'behind'; for (const f of HOOKS.layers) f(dctx); layerPass = 'front'; }
    behind.forEach(L => drawText(dctx, L, T));
    runSegmentation();
    if (maskReady) {
      pctx.clearRect(0, 0, W, H); pctx.globalCompositeOperation = 'source-over'; pctx.drawImage(frameC, 0, 0);
      pctx.globalCompositeOperation = 'destination-in'; pctx.filter = `blur(${2 * W / 1080}px)`; pctx.drawImage(maskC, 0, 0, W, H);
      pctx.filter = 'none'; pctx.globalCompositeOperation = 'source-over';
      dctx.drawImage(personC, 0, 0);
    }
  }
  if (layersOn) for (const f of HOOKS.layers) f(dctx);
  front.forEach(L => drawText(dctx, L, T));
  drawFx(dctx);
  for (const f of HOOKS.afterFx) f(dctx);
  // selection outline
  if (!exporting) for (const sx of [sel, ...multi]) if (sx && (sx.kind === 'text' || sx.kind === 'layer') && textBoxes[sx.id]) { const b = textBoxes[sx.id]; dctx.lineWidth = 2; dctx.setLineDash([6, 4]); dctx.strokeStyle = '#000'; dctx.lineDashOffset = 5; dctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12); dctx.strokeStyle = '#fff'; dctx.lineDashOffset = 0; dctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12); dctx.setLineDash([]); }
  // raw
  rctx.fillStyle = '#000'; rctx.fillRect(0, 0, raw.width, raw.height);
  if (c && $('#showRaw').checked) {
    const a = assets[c.asset];
    if (a && a.el && (a.type === 'image' || a.el.readyState >= 2)) {
      const s = Math.min(raw.width / a.w, raw.height / a.h); const dw = a.w * s, dh = a.h * s;
      rctx.drawImage(a.el, (raw.width - dw) / 2, (raw.height - dh) / 2, dw, dh);
    }
  }
  for (const f of HOOKS.afterDraw) f();
  $('#tc').textContent = fmt(T) + ' / ' + fmt(total());
  const ph = $('#playhead'); ph.style.left = (T * pps) + 'px';
}

/* ---------------- playback ---------------- */
let audioCtx = null, recDest = null;
function ensureAudio(a) {
  if (!audioCtx) { audioCtx = new AudioContext(); recDest = audioCtx.createMediaStreamDestination(); }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  if (a && a.el && a.type !== 'image' && !a.node) {
    a.node = audioCtx.createMediaElementSource(a.el); a.gain = audioCtx.createGain();
    if (HOOKS.audioChain) { a.chain = HOOKS.audioChain(); a.node.connect(a.chain.input); a.chain.output.connect(a.gain); } else a.node.connect(a.gain);
    a.gain.connect(audioCtx.destination); a.gain.connect(recDest);
  }
}
function syncMedia(seekOnly) {
  const c = clipAt(T); if (!c) return;
  const a = assets[c.asset]; if (!a || !a.el) return;
  for (const o of Object.values(assets)) if (o !== a && o.el && o.type !== 'image' && !o.el.paused) o.el.pause();
  if (a.type === 'image') return;
  if (c.freeze || c.reverse) { if (!a.el.paused) a.el.pause(); if (c.freeze && Math.abs(a.el.currentTime - c.in) > .02) a.el.currentTime = c.in; activeClip = c.id; return; }
  const want = srcAt(c, T - c._s);
  if (Math.abs(a.el.currentTime - want) > (playing ? .3 : .02) || activeClip !== c.id) a.el.currentTime = want;
  a.el.playbackRate = clamp(speedAt(c, T - c._s), .0625, 16);
  if (a.gain) a.gain.gain.value = (c.mute || (S.tracks.video && S.tracks.video.mute)) ? 0 : (c.volume ?? 1);
  if (a.chain) a.chain.set(c);
  activeClip = c.id;
  if (!seekOnly && playing && a.el.paused) a.el.play().catch(() => {});
}
let lastTick = 0, needDraw = true, lastDrawT = 0;
const markDraw = () => { needDraw = true; };
function tick(now) {
  if (playing) {
    const c = clipAt(T); const a = c && assets[c.asset];
    const dt = lastTick ? (now - lastTick) / 1000 : 0;
    const still = c && a && (a.type === 'image' || c.freeze || c.reverse);
    if (!c || !a || !a.el) { stop(); }
    else if (still) { if (activeClip !== c.id) syncMedia(); T += dt; }
    else if (activeClip === c.id && !a.el.seeking && !a.el.paused) { T = c._s + tlAt(c, a.el.currentTime); if (isRamp(c)) a.el.playbackRate = clamp(speedAt(c, T - c._s), .0625, 16); }
    else if (activeClip !== c.id) syncMedia();
    if (c && (T >= c._e - .01 || (!still && ((a.el && a.el.ended) || (a.el.currentTime >= c.out - .02 && activeClip === c.id))))) {
      T = c._e + 1e-4;
      if (a.el && a.type !== 'image') a.el.pause();
      if (T >= layout() - 1e-3) { if (S.texts.some(x => x.end > T)) { /* trailing text over black */ } stop(); if (exporting) finishExport(); }
      else syncMedia();
    }
    syncAudio();
    for (const f of HOOKS.tick) f(dt);
    autoscroll();
  }
  lastTick = now;
  // only repaint when something changed (playing, editing, scrubbing) — repainting a still frame 60×/s made phones lag
  if (playing || needDraw || exporting || now - lastDrawT > 1000) { needDraw = false; lastDrawT = now; draw(); }
  requestAnimationFrame(tick);
}
function play() {
  if (!S.clips.length) return;
  if (S.clips.some(c => !assets[c.asset] || !assets[c.asset].el)) return status('Re-import your clips first (same files) — they need relinking after a reload.');
  if (T >= layout() - .05) T = 0;
  playing = true; const c = clipAt(T); ensureAudio(c && assets[c.asset]);
  Object.values(assets).forEach(a => ensureAudio(a));
  activeClip = null; syncMedia();
  $('#bPlay').textContent = '❚❚ Pause';
}
function stop() { playing = false; Object.values(assets).forEach(a => a.el && a.type !== 'image' && a.el.pause()); syncAudio(); for (const f of HOOKS.stop) f(); $('#bPlay').textContent = '▶ Play'; if (vo) stopVoiceover(); }

/* ---------------- audio track (music, sound effects, voiceover) ---------------- */
const audEls = {};          // audio item id -> {el, gain, url}
function audNode(x) {
  const a = assets[x.asset]; if (!a || !a.url) return null;
  let n = audEls[x.id];
  if (n && n.url === a.url) return n;
  if (!audioCtx) return null;
  const el = new Audio(a.url); el.preload = 'auto';
  const src = audioCtx.createMediaElementSource(el), gain = audioCtx.createGain();
  let chain = null; if (HOOKS.audioChain) { chain = HOOKS.audioChain(); src.connect(chain.input); chain.output.connect(gain); } else src.connect(gain);
  gain.connect(audioCtx.destination); gain.connect(recDest);
  return audEls[x.id] = { el, gain, url: a.url, chain };
}
function audGain(x, local) {
  if (x.mute || (S.tracks.audio && S.tracks.audio.mute)) return 0;
  let g = x.volume ?? 1; const len = audLen(x);
  if (x.fadeIn && local < x.fadeIn) g *= local / x.fadeIn;
  if (x.fadeOut && len - local < x.fadeOut) g *= (len - local) / x.fadeOut;
  // auto-duck: quieter while a caption (speech) is on screen
  if (x.duck && S.texts.some(L => L.auto && T >= L.start && T <= L.end)) g *= 1 - x.duck;
  return clamp(g, 0, 4);
}
function syncAudio() {
  const live = new Set();
  for (const x of S.audio) {
    live.add(x.id);
    const local = T - x.start, inside = local >= 0 && local < audLen(x);
    if (!playing || !inside) { const n = audEls[x.id]; if (n && !n.el.paused) n.el.pause(); continue; }
    ensureAudio(); const n = audNode(x); if (!n) continue;
    const want = x.in + local;
    const drift = n.el.currentTime - want;
    if (n.el.paused || Math.abs(drift) > .25) { n.el.currentTime = want; n.el.playbackRate = 1; }
    // tight lip-sync: gently speed up / slow down instead of jumping (inaudible, keeps within a frame)
    else n.el.playbackRate = Math.abs(drift) > .012 ? 1 - clamp(drift * 1.5, -.08, .08) : 1;
    n.gain.gain.value = audGain(x, local); if (n.chain) n.chain.set(x);
    if (n.el.paused) n.el.play().catch(() => {});
  }
  for (const id in audEls) if (!live.has(id)) { audEls[id].el.pause(); }
}
function newAud(a, start) { return { id: uid(), asset: a.id, start: Math.max(0, start), in: 0, out: a.duration, volume: 1, fadeIn: 0, fadeOut: 0, mute: false, duck: 0 }; }
// waveform peaks for audio blocks
const peaks = {};
async function getPeaks(a) {
  if (peaks[a.id] || !a.url) return peaks[a.id];
  peaks[a.id] = 'loading';
  try {
    ensureAudio(); const buf = await audioCtx.decodeAudioData(await (await fetch(a.url)).arrayBuffer());
    const ch = buf.getChannelData(0), per = Math.floor(buf.sampleRate / 50), out = new Float32Array(Math.ceil(ch.length / per));
    for (let i = 0; i < out.length; i++) { let m = 0; for (let j = i * per; j < (i + 1) * per && j < ch.length; j++) m = Math.max(m, Math.abs(ch[j])); out[i] = m; }
    let mx = 0; for (const v of out) mx = Math.max(mx, v); if (mx > 0) for (let i = 0; i < out.length; i++) out[i] /= mx;
    peaks[a.id] = out; renderTimeline();
  } catch (e) { peaks[a.id] = null; }
  return peaks[a.id];
}

/* ---------------- voiceover (record from the mic while the edit plays) ---------------- */
let vo = null;
async function startVoiceover() {
  if (vo) return stopVoiceover();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const types = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
    const mr = new MediaRecorder(stream, { mimeType: types.find(t => MediaRecorder.isTypeSupported(t)) });
    const parts = [], at = T;
    mr.ondataavailable = e => e.data.size && parts.push(e.data);
    mr.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(parts, { type: mr.mimeType });
      const n = S.audio.filter(x => (assets[x.asset]?.name || '').startsWith('Voiceover')).length + 1;
      addFiles([new File([blob], `Voiceover ${n}.${mr.mimeType.includes('mp4') ? 'm4a' : 'webm'}`, { type: mr.mimeType })], { start: at });
      $('#bVo').textContent = '● Voiceover'; $('#bVo').classList.remove('acc');
    };
    vo = mr; mr.start(250);
    $('#bVo').textContent = '■ Stop recording'; $('#bVo').classList.add('acc');
    status('Recording voiceover… talk over the video. Press Stop (or Space) when done. Headphones stop echo.');
    if (S.clips.length) play();
  } catch (e) { status('Microphone not available: ' + e.message); }
}
function stopVoiceover() { const m = vo; vo = null; if (m && m.state !== 'inactive') m.stop(); if (playing) stop(); }
function seek(t) { T = clamp(t, 0, total()); activeClip = null; syncMedia(true); renderInspectorTimes(); }
function autoscroll() { const sc = $('#tlscroll'); const x = T * pps + TLG; if (x > sc.scrollLeft + sc.clientWidth - 60 || x < sc.scrollLeft + TLG) sc.scrollLeft = x - TLG - 40; }

/* ---------------- import ---------------- */
function addFiles(files, opts = {}) {
  for (const f of files) {
    const ft = f.type || (/\.(mp3|m4a|wav|aac|ogg|oga|flac|opus|caf|aiff?)$/i.test(f.name) ? 'audio/x' : /\.(jpe?g|png|gif|webp|heic|heif|avif|bmp)$/i.test(f.name) ? 'image/x' : /\.(mov|mp4|m4v|webm|mkv|3gp|avi)$/i.test(f.name) ? 'video/x' : '');
    if (!ft || !/^(audio|image|video)\//.test(ft)) { status(`${f.name} isn't a video, photo or audio file — skipped.`); continue; }
    const type = opts.asAudio || ft.startsWith('audio') ? 'audio' : ft.startsWith('image') ? 'image' : 'video';
    // relink missing asset with same name+size
    let a = Object.values(assets).find(x => x.missing && x.name === f.name && x.size === f.size);
    if (!a) { a = { id: uid(), name: f.name, size: f.size, type }; assets[a.id] = a; }
    a.missing = false; a.type = type; a.url = URL.createObjectURL(f); a.file = f; a._start = opts.start; a._asLayer = !!opts.asLayer;
    loadAssetEl(a, true);
  }
}
function loadAssetEl(a, autoAdd) {
  if (a.type === 'image') {
    const img = new Image(); img.onload = () => { a.el = img; a.w = img.naturalWidth; a.h = img.naturalHeight; a.duration = a.duration || 3; ready(a, autoAdd); }; img.onerror = () => status(/\.hei[cf]$/i.test(a.name) ? `${a.name} is an iPhone HEIC photo this browser can't open. On the iPhone: Settings → Camera → Formats → Most Compatible, or share it as JPEG.` : 'Could not open ' + a.name); img.src = a.url; return;
  }
  loadVideoEl(a, autoAdd, 0);
}
function loadVideoEl(a, autoAdd, attempt) {
  const v = document.createElement('video'); v.preload = 'auto'; v.playsInline = true;
  v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
  let done = false, failed = false;
  const go = () => {
    if (done || failed || (a.type === 'video' && !v.videoWidth && v.readyState < 1)) return; done = true; clearTimeout(slow);
    if (a.type === 'video' && !v.videoWidth) { status(`${a.name}: this browser can play its sound but not its picture. It's probably iPhone HEVC video. Use Safari, or set iPhone Settings → Camera → Formats → Most Compatible.`); }
    a.el = v; a.w = v.videoWidth || 1080; a.h = v.videoHeight || 1920;
    if (isFinite(v.duration) && v.duration > 0) { a.duration = v.duration; return ready(a, autoAdd); }
    // recorded files (voiceover) report no duration until you seek to the end
    v.addEventListener('durationchange', function f() { if (!isFinite(v.duration)) return; v.removeEventListener('durationchange', f); a.duration = v.duration; v.currentTime = 0; ready(a, autoAdd); });
    v.currentTime = 1e7;
  };
  v.addEventListener('loadeddata', go, { once: true });
  // iPhone Safari may stop after the metadata and never load a frame of a video that isn't on screen.
  // If no frame has arrived shortly after the metadata, ask for one (a tiny seek) — but never seek earlier,
  // because seeking while the first frames are still loading makes WebKit fail to decode.
  v.addEventListener('loadedmetadata', () => setTimeout(() => {
    if (done || failed) return;
    if (v.readyState < 2) { v.addEventListener('seeked', go, { once: true }); try { v.currentTime = Math.min(.05, (v.duration || 1) / 2); } catch (e) { } }
    setTimeout(go, 2500);
  }, 1200), { once: true });
  const slow = setTimeout(() => { if (!done && !failed) status(`Still opening ${a.name}… big 4K files from a phone can take a while.`); }, 7000);
  v.addEventListener('seeked', () => { if (done && !playing) draw(); });
  v.addEventListener('error', () => {
    if (done) { console.warn('media error after load', a.name, v.error); return; }   // the clip is in; a later hiccup is not "can't open"
    failed = true; clearTimeout(slow);
    if (attempt < 2) { status(`Opening ${a.name} again…`); v.removeAttribute('src'); v.load(); setTimeout(() => loadVideoEl(a, autoAdd, attempt + 1), 400 + attempt * 600); return; }
    const code = v.error ? v.error.code : 0;
    status(`Could not open ${a.name}${code ? ` (error ${code})` : ''}` + (/\.mov$/i.test(a.name) ? ' — if it is iPhone HEVC video, use Safari, or film with Settings → Camera → Formats → Most Compatible.' : ' (try an MP4/H.264 file).'));
  });
  v.src = a.url; v.load();
}
function ready(a, autoAdd) {
  const th = document.createElement('canvas'); th.width = th.height = 88; const x = th.getContext('2d');
  if (a.type === 'audio') { x.fillStyle = '#111'; x.fillRect(0, 0, 88, 88); x.fillStyle = '#fff'; x.font = '44px Inter'; x.textAlign = 'center'; x.fillText('♪', 44, 60); }
  else { const s = Math.max(88 / a.w, 88 / a.h); x.drawImage(a.el, (88 - a.w * s) / 2, (88 - a.h * s) / 2, a.w * s, a.h * s); }
  a.thumb = th;
  if (autoAdd && a.type === 'audio') { if (!S.audio.some(x => x.asset === a.id)) { snap(true); S.audio.push(newAud(a, a._start ?? (S.audio.length ? T : 0))); } getPeaks(a); }
  else if (autoAdd && a._asLayer) { a._asLayer = false; snap(true); if (!S.layers.some(y => y.asset === a.id)) { addMediaLayer(a, a._start ?? T); return; } }
  else if (autoAdd && !S.clips.some(c => c.asset === a.id)) { snap(true); S.clips.push(newClip(a)); }
  if (a.type === 'audio') getPeaks(a);
  status(`Added ${a.name} (${a.duration.toFixed(1)}s).`);
  renderAll(); save();
}
function newClip(a) { return { id: uid(), asset: a.id, in: 0, out: a.duration, speed: 1, look: 'none', zoom: 1, zoomEnd: null, panX: 0, panY: 0, kenburns: false, transition: 'cut', outro: 'none', fit: 'cover', rotate: 0, flipX: false, flipY: false, volume: 1, mute: false }; }
function freezeFrame() {
  const c = clipAt(T); if (!c) return status('Move the playhead over a clip first.');
  const a = assets[c.asset]; if (!a || a.type === 'image' || c.freeze) return status('Freeze frame works on video clips.');
  const local = srcAt(c, T - c._s);
  snap(true);
  const frz = { ...c, id: uid(), freeze: true, hold: 1.5, in: local, out: local, speed: 1, transition: 'cut', outro: 'none', zoomEnd: null, kenburns: false };
  const idx = S.clips.indexOf(c);
  if (c.reverse) { if (Math.abs(local - c.out) < .05) S.clips.splice(idx, 0, frz); else if (local - c.in < .05) S.clips.splice(idx + 1, 0, frz); else { const second = { ...c, id: uid(), out: local, transition: 'cut' }; c.in = local; c.outro = 'none'; S.clips.splice(idx + 1, 0, frz, second); } }
  else if (local - c.in < .05) S.clips.splice(idx, 0, frz);
  else if (c.out - local < .05) S.clips.splice(idx + 1, 0, frz);
  else { const second = { ...c, id: uid(), in: local, transition: 'cut' }; c.out = local; c.outro = 'none'; S.clips.splice(idx + 1, 0, frz, second); }
  sel = { kind: 'clip', id: frz.id }; renderAll(); save(); status('Freeze frame added (1.5s). Change its length on the right.');
}

/* ---------------- silence cutter ---------------- */
async function cutSilences() {
  const c = sel && sel.kind === 'clip' ? findSel() : S.clips[0];
  if (!c) return status('Select a clip first.');
  const a = assets[c.asset]; if (!a.file && !a.url) return;
  busy('Listening for pauses…');
  try {
    ensureAudio();
    const buf = await audioCtx.decodeAudioData(await (await fetch(a.url)).arrayBuffer());
    const sr = buf.sampleRate, ch = buf.getChannelData(0), win = Math.round(sr * .02);
    const th = Math.pow(10, (+localStorage.getItem('cd.silDb') || -38) / 20), minSil = .35, pad = .08;
    const keeps = []; let inSpeech = false, segStart = c.in, silStart = null;
    for (let t = c.in; t < c.out; t += .02) {
      const i0 = Math.floor(t * sr); let sum = 0; for (let i = i0; i < i0 + win && i < ch.length; i++) sum += ch[i] * ch[i];
      const loud = Math.sqrt(sum / win) > th;
      if (loud) { if (silStart !== null && t - silStart >= minSil) { keeps.push([segStart, silStart + pad]); segStart = t - pad; } silStart = null; inSpeech = true; }
      else if (silStart === null) silStart = t;
    }
    if (silStart === null || c.out - silStart < minSil) keeps.push([segStart, c.out]); else keeps.push([segStart, silStart + pad]);
    const parts = keeps.map(([i, o]) => [Math.max(c.in, i), Math.min(c.out, o)]).filter(([i, o]) => o - i > .12);
    if (!inSpeech || parts.length < 1) { busy(false); return status('No speech found to keep — nothing cut.'); }
    const removed = (c.out - c.in) - parts.reduce((s, [i, o]) => s + o - i, 0);
    snap(true);
    const idx = S.clips.indexOf(c);
    S.clips.splice(idx, 1, ...parts.map(([i, o], k) => ({ ...c, id: uid(), in: i, out: o, transition: k ? 'cut' : c.transition })));
    sel = null; busy(false); renderAll(); save();
    status(`Cut ${parts.length - 1} pauses — removed ${removed.toFixed(1)}s of silence.`);
  } catch (e) { busy(false); console.error(e); status('Silence cut failed: ' + e.message); }
}

/* ---------------- editing ops ---------------- */
function split() {
  if (sel && sel.kind === 'text') {
    const L = findSel(); if (T <= L.start || T >= L.end) return; snap(true);
    const n = { ...L, id: uid(), start: T }; L.end = T; S.texts.push(n); renderAll(); save(); return;
  }
  if (sel && sel.kind === 'layer') {
    const y = findSel(); if (T <= y.start + .05 || T >= y.end - .05) return; snap(true);
    const n = { ...JSON.parse(JSON.stringify(y)), id: uid(), start: T, in: (y.in || 0) + (T - y.start) * (y.speed || 1) }; y.end = T;
    if (y.kf) { n.kf = {}; for (const k in y.kf) n.kf[k] = y.kf[k].map(([t, v]) => [t - (T - y.start), v]); }
    S.layers.splice(S.layers.indexOf(y) + 1, 0, n); renderAll(); save(); return;
  }
  if (sel && sel.kind === 'aud') {
    const x = findSel(), local = T - x.start; if (local < .05 || audLen(x) - local < .05) return; snap(true);
    const n = { ...x, id: uid(), start: T, in: x.in + local, fadeIn: 0 }; x.out = x.in + local; x.fadeOut = 0; S.audio.push(n); renderAll(); save(); return;
  }
  const c = clipAt(T); if (!c) return;
  if (c.freeze) { const d = T - c._s; if (d < .05 || c.hold - d < .05) return; snap(true); const n = { ...c, id: uid(), hold: c.hold - d }; c.hold = d; S.clips.splice(S.clips.indexOf(c) + 1, 0, n); renderAll(); save(); return; }
  const local = srcAt(c, T - c._s);
  if (local - c.in < .05 || c.out - local < .05) return;
  if (isRamp(c)) return status('Splitting a speed-ramped clip would change the ramp — set Ramp to None first.');
  snap(true); let n;
  if (c.reverse) { n = { ...c, id: uid(), out: local, transition: 'cut' }; c.in = local; }
  else { n = { ...c, id: uid(), in: local, transition: 'cut' }; c.out = local; }
  S.clips.splice(S.clips.indexOf(c) + 1, 0, n); sel = { kind: 'clip', id: n.id }; renderAll(); save();
}
function del() {
  if (!sel) return; snap(true);
  for (const sx of [sel, ...multi]) {
    if (sx.kind === 'clip') S.clips = S.clips.filter(c => c.id !== sx.id); else if (sx.kind === 'aud') S.audio = S.audio.filter(x => x.id !== sx.id);
    else if (sx.kind === 'layer') S.layers = S.layers.filter(x => x.id !== sx.id); else S.texts = S.texts.filter(x => x.id !== sx.id);
  }
  sel = null; multi = []; renderAll(); save();
}
/* markers (M), jump with [ and ] */
const MARK_COLORS = ['#ffffff', '#ff3b30', '#ffd23d', '#3ecf6e', '#3d8bff', '#ff5fa2'];
function addMarker(label = '') { snap(true); const m = { id: uid(), t: +T.toFixed(3), color: MARK_COLORS[S.markers.length % MARK_COLORS.length], label }; S.markers.push(m); S.markers.sort((a, b) => a.t - b.t); renderTimeline(); save(); status(`Marker at ${fmt(T)} — double-click it to name it, right-click to delete. [ and ] jump between markers.`); }
function jumpMarker(dir) { const pts = S.markers.map(m => m.t); const t = dir > 0 ? pts.find(x => x > T + 1e-3) : [...pts].reverse().find(x => x < T - 1e-3); if (t != null) { stop(); seek(t); } }
function jumpEdit(dir) { layout(); const pts = [0, ...S.clips.map(c => c._e)]; const t = dir > 0 ? pts.find(x => x > T + 1e-3) : [...pts].reverse().find(x => x < T - 1e-3); if (t != null) { stop(); seek(t); } }
const isSel = id => (sel && sel.id === id) || multi.some(m => m.id === id);
function addText(preset = 'Caption', extra = {}) {
  snap(true);
  const p = TEXT_PRESETS[preset] || {};
  const L = { ...TEXT_DEFAULT, ...p, id: uid(), preset, start: T, end: Math.min(T + 3, Math.max(T + 3, total())), ...extra };
  if (preset === 'Behind subject') L.text = 'TOKYO';
  if (preset === 'Location tag') L.text = 'KYOTO, JAPAN\n35.0116°N 135.7681°E';
  if (preset === 'VHS stamp') L.text = 'FEB 5 2000\n2:55:56 PM';
  if (preset === 'Title box') L.text = 'How I edit my videos';
  S.texts.push(L); sel = { kind: 'text', id: L.id }; renderAll(); save();
  if (L.behind) loadSegmenter();
  return L;
}
function addNote(text) {
  if (!text) return; snap(true); S.notes.push({ id: uid(), t: +T.toFixed(2), text, done: false });
  S.notes.sort((a, b) => a.t - b.t); renderNotes(); renderTimeline(); save();
}

/* ---------------- SRT import ---------------- */
function parseSrt(txt) {
  const out = []; const toS = s => { const m = s.trim().replace(',', '.').split(':').map(Number); return m.length === 3 ? m[0] * 3600 + m[1] * 60 + m[2] : m[0] * 60 + m[1]; };
  for (const block of txt.replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n').filter(Boolean); const i = lines.findIndex(l => l.includes('-->')); if (i < 0) continue;
    const [a, b] = lines[i].split('-->'); out.push({ start: toS(a), end: toS(b.split(' ').filter(Boolean)[0]), text: lines.slice(i + 1).join('\n') });
  }
  return out;
}

/* ---------------- auto-captions (Whisper, runs in the browser) ---------------- */
let asr = null, asrKey = '';
const pcmCache = {};
function capStyle() { if (!S.cap) S.cap = { ...CAP_DEFAULT, ...pick({ ...TEXT_DEFAULT, ...TEXT_PRESETS['Word pop'] }) }; return S.cap; }
function pick(o) { const r = {}; CAP_STYLE_KEYS.forEach(k => { if (o[k] !== undefined) r[k] = o[k]; }); return r; }
async function loadAsr(model, device) {
  const key = model + device; if (asr && asrKey === key) return asr;
  const tf = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3');
  const files = {};
  asr = await tf.pipeline('automatic-speech-recognition', model, {
    device, dtype: device === 'webgpu' ? 'fp32' : 'q8',
    progress_callback: p => { if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; const v = Object.values(files); const l = v.reduce((a, b) => a + b[0], 0), t = v.reduce((a, b) => a + b[1], 0); busy(`Downloading caption AI (first time only)… ${(l / 1e6).toFixed(0)} / ${(t / 1e6).toFixed(0)} MB`); } } });
  asrKey = key; return asr;
}
async function pcm16k(a) {
  if (pcmCache[a.id]) return pcmCache[a.id];
  ensureAudio();
  const buf = await audioCtx.decodeAudioData(await (await fetch(a.url)).arrayBuffer());
  const off = new OfflineAudioContext(1, Math.ceil(buf.duration * 16000), 16000);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  return pcmCache[a.id] = (await off.startRendering()).getChannelData(0);
}
async function transcribeAsset(a, cs) {
  const audio = await pcm16k(a);
  const opts = { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5 };
  if (!cs.model.includes('.en') && cs.lang !== 'auto') { opts.language = cs.lang; opts.task = 'transcribe'; }
  let out;
  try { await loadAsr(cs.model, navigator.gpu ? 'webgpu' : 'wasm'); busy(`Listening to ${a.name}…`); out = await asr(audio, opts); }
  catch (e) { console.warn('webgpu failed, using wasm', e); await loadAsr(cs.model, 'wasm'); busy(`Listening to ${a.name} (slower mode)…`); out = await asr(audio, opts); }
  return (out.chunks || []).map(c => ({ w: c.text.trim(), s: c.timestamp[0], e: c.timestamp[1] ?? c.timestamp[0] + .3 })).filter(x => x.w);
}
async function autoCaptions() {
  if (!S.clips.length) return status('Add a clip with speech first.');
  const cs = capStyle(); S.capSrc = S.capSrc || {};
  const ids = [...new Set(S.clips.map(c => c.asset))].filter(id => assets[id] && assets[id].type !== 'image' && !assets[id].missing);
  busy('Loading caption AI…');
  try {
    for (const id of ids) S.capSrc[id] = await transcribeAsset(assets[id], cs);
    snap(true); const n = rebuildCaptions(); busy(false); renderAll(); save();
    status(n ? `Added ${n} captions. Change font / size for all of them on the right.` : 'No speech found.');
    sel = null; renderInspector();
  } catch (e) { busy(false); console.error(e); status('Auto-captions failed: ' + e.message); }
}
// map source-time words through the current edit -> timeline caption layers
function rebuildCaptions() {
  const cs = capStyle(); layout(); S.capSrc = S.capSrc || {};
  const words = [];
  for (const c of S.clips) for (const w of (S.capSrc[c.asset] || [])) {
    const mid = (w.s + w.e) / 2; if (mid < c.in || mid > c.out) continue;
    if (c.freeze) continue;
    let s0 = c._s + tlAt(c, Math.max(w.s, c.in)), e0 = c._s + tlAt(c, Math.min(w.e, c.out)); if (e0 < s0) [s0, e0] = [e0, s0];
    words.push({ w: w.w, s: s0, e: e0 });
  }
  words.sort((a, b) => a.s - b.s);
  const groups = []; let g = [];
  words.forEach((w, i) => {
    const prev = g[g.length - 1];
    if (g.length && (g.length >= cs.maxWords || w.s - prev.e > .6 || /[.?!,]$/.test(prev.w))) { groups.push(g); g = []; }
    g.push(w); if (i === words.length - 1) groups.push(g);
  });
  S.texts = S.texts.filter(x => !x.auto);
  const base = { ...TEXT_DEFAULT, ...TEXT_PRESETS[cs.preset] || {}, ...pick(cs) };
  groups.forEach((g, i) => {
    const start = g[0].s, next = groups[i + 1] ? groups[i + 1][0].s : Infinity;
    const end = Math.min(Math.max(g[g.length - 1].e + .25, start + .4), next);
    let text = g.map(w => w.w).join(' '); if (cs.upper) text = text.toUpperCase();
    S.texts.push({ ...base, id: uid(), auto: true, preset: cs.preset, text, raw: g.map(w => w.w).join(' '), start, end, words: g.map(w => ({ s: w.s - start, e: w.e - start })) });
  });
  if (cs.behind) loadSegmenter();
  return groups.length;
}
function restyleCaptions(patch) {
  const cs = capStyle(); Object.assign(cs, patch);
  S.texts.forEach(L => { if (!L.auto) return; Object.assign(L, pick(patch)); if ('upper' in patch) L.text = patch.upper ? L.text.toUpperCase() : (L.raw && L.raw.toUpperCase() === L.text ? L.raw : L.text.toLowerCase().replace(/(^|[.?!]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase())); });
  if (cs.behind) loadSegmenter();
}
function captionPanel() {
  const cs = capStyle(), has = S.texts.some(x => x.auto);
  const langs = { auto: 'Auto-detect', en: 'English', pl: 'Polish', es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese', it: 'Italian', nl: 'Dutch' };
  const models = { 'onnx-community/whisper-tiny_timestamped': 'Fast (tiny, ~40 MB)', 'onnx-community/whisper-base_timestamped': 'Balanced (base, ~80 MB)', 'onnx-community/whisper-small_timestamped': 'Best (small, ~250 MB)' };
  const r = (k, min, max, step) => `<input type="range" data-cap="${k}" min="${min}" max="${max}" step="${step}" value="${cs[k] ?? 0}"><span class="v" data-capv="${k}">${(+(cs[k] ?? 0)).toFixed(step < 1 ? 2 : 0)}</span>`;
  return `<h3>Auto-captions</h3>
    ${field('Accuracy', `<select data-cap="model">${Object.entries(models).map(([k, v]) => `<option value="${k}" ${cs.model === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
    ${field('Language', `<select data-cap="lang">${Object.entries(langs).map(([k, v]) => `<option value="${k}" ${cs.lang === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
    <div class="row"><button class="acc" id="capGo" style="flex:1">✦ ${has ? 'Re-generate captions' : 'Generate captions'}</button>${has ? '<button id="capSync" title="Re-fit captions after you cut / move clips">Re-sync</button>' : ''}</div>
    <div class="hint" style="margin-bottom:8px">Runs on your computer. Your audio never leaves it.</div>
    <h3>Caption style <span class="hint">(all captions)</span></h3>
    <div class="chips">${Object.keys(TEXT_PRESETS).map(p => `<span class="chip ${cs.preset === p ? 'on' : ''}" data-cappreset="${p}">${p}</span>`).join('')}</div>
    ${field('Font', `<select data-cap="font">${FONTS.map(f => `<option ${cs.font === f ? 'selected' : ''}>${f}</option>`).join('')}</select>`)}
    ${field('Size', r('size', 20, 300, 1))}
    ${field('Weight', `<select data-cap="weight">${[400, 600, 800, 900].map(w => `<option ${+cs.weight === w ? 'selected' : ''}>${w}</option>`).join('')}</select>`)}
    ${field('Colour', `<input type="color" data-cap="color" value="${cs.color}"> <span class="hint">highlight</span> <input type="color" data-cap="hl" value="${cs.hl || '#ffd23d'}">`)}
    ${field('Outline', r('stroke', 0, 14, .5) + `<input type="color" data-cap="strokeColor" value="${cs.strokeColor || '#000000'}">`)}
    ${field('Shadow', r('shadow', 0, 40, 1))}
    ${field('Position', r('y', .05, .95, .01))}
    ${field('Words / caption', r('maxWords', 1, 8, 1))}
    ${field('Animation', `<select data-cap="anim">${Object.entries(ANIMS).map(([k, v]) => `<option value="${k}" ${cs.anim === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
    ${field('UPPERCASE', `<input type="checkbox" data-cap="upper" ${cs.upper ? 'checked' : ''}>`)}
    ${field('Behind subject', `<input type="checkbox" data-cap="behind" ${cs.behind ? 'checked' : ''}>`)}`;
}
function wireCaptionPanel(el) {
  const go = el.querySelector('#capGo'); if (!go) return;
  go.onclick = autoCaptions;
  const sy = el.querySelector('#capSync'); if (sy) sy.onclick = () => { snap(true); const n = rebuildCaptions(); renderAll(); save(); status(`Re-synced ${n} captions to the current edit.`); };
  el.querySelectorAll('[data-cappreset]').forEach(c => c.onclick = () => {
    snap(true); const p = c.dataset.cappreset; const st = pick({ ...TEXT_DEFAULT, ...TEXT_PRESETS[p] });
    if (p !== 'Word pop' && p !== 'Caption') { st.y = capStyle().y; st.x = .5; st.align = 'center'; if (st.anim === 'type' || st.anim === 'none') st.anim = 'pop'; }
    restyleCaptions({ ...st, preset: p }); S.texts.forEach(L => { if (L.auto) L.preset = p; }); renderAll(); save();
  });
  el.querySelectorAll('[data-cap]').forEach(inp => {
    const k = inp.dataset.cap;
    const h = () => {
      snap();
      let v = inp.type === 'checkbox' ? inp.checked : (inp.type === 'range' || k === 'weight') ? +inp.value : inp.value;
      const sv = el.querySelector(`[data-capv="${k}"]`); if (sv) sv.textContent = (+v).toFixed(+inp.step < 1 ? 2 : 0);
      if (k === 'model' || k === 'lang') { capStyle()[k] = v; }
      else if (k === 'maxWords') { capStyle().maxWords = v; if (S.texts.some(x => x.auto)) rebuildCaptions(); renderTimeline(); }
      else { restyleCaptions({ [k]: v }); if (k === 'upper' || k === 'behind') renderTimeline(); else draw(); }
      save();
    };
    inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'checkbox' ? 'change' : 'input', h);
  });
}

/* ---------------- Claude round-trip ---------------- */
function exportForClaude() {
  layout();
  const out = {
    _howto: 'PCAM project. Edit clips/texts/fx and paste back into "Apply Claude\'s edit". Times in seconds. Clip in/out are source-clip times; texts use timeline time. Positions x/y are 0-1 of the frame.',
    aspect: S.aspect, fx: S.fx,
    assets: Object.values(assets).map(a => ({ name: a.name, type: a.type, duration: +(a.duration || 0).toFixed(2) })),
    clips: S.clips.map(c => { const { id, _s, _e, _local, asset, ...r } = c; return { asset: assets[asset]?.name, timelineStart: +_s.toFixed(2), ...r, in: +c.in.toFixed(2), out: +c.out.toFixed(2) }; }),
    texts: S.texts.map(({ id, ...r }) => r),
    audio: S.audio.map(({ id, _lane, asset, ...r }) => ({ asset: assets[asset]?.name, ...r })),
    notes: S.notes.filter(n => !n.done).map(n => ({ at: fmt(n.t), t: n.t, note: n.text })),
    options: { looks: Object.keys(LOOKS), transitions: Object.keys(TRANSITIONS), outros: Object.keys(OUTROS), fits: Object.keys(FITS), clipFields: ATTR_KEYS, textAnims: Object.keys(ANIMS), fonts: FONTS, textPresets: Object.keys(TEXT_PRESETS) },
  };
  return JSON.stringify(out, null, 1);
}
function applyFromClaude(txt) {
  const m = txt.match(/\{[\s\S]*\}/); if (!m) throw new Error('No JSON found');
  const j = JSON.parse(m[0]); snap(true);
  const byName = n => Object.values(assets).find(a => a.name === n);
  if (j.aspect && ASPECTS[j.aspect]) S.aspect = j.aspect;
  if (j.fx) S.fx = { ...S.fx, ...j.fx };
  if (Array.isArray(j.clips)) S.clips = j.clips.map(c => { const a = byName(c.asset) || Object.values(assets)[0]; const { timelineStart, asset, ...r } = c; return { ...newClip(a), ...r, id: uid(), asset: a.id }; });
  if (Array.isArray(j.audio)) S.audio = j.audio.map(x => { const a = byName(x.asset); return a ? { ...newAud(a, 0), ...x, id: uid(), asset: a.id } : null; }).filter(Boolean);
  if (Array.isArray(j.texts)) S.texts = j.texts.map(x => ({ ...TEXT_DEFAULT, ...(TEXT_PRESETS[x.preset] || {}), ...x, id: uid() }));
  if (Array.isArray(j.notes)) { /* notes handled: mark all current as done */ S.notes.forEach(n => n.done = true); }
  if (S.texts.some(x => x.behind)) loadSegmenter();
  sel = null; afterLoad(); save();
}

/* ---------------- copy / paste, project files ---------------- */
let clipAttrs = null, clipboardItem = null;
const exportPick = () => localStorage.getItem('pcam.res') || 'auto';
const exportRes = () => { const r = exportPick(); return r === 'auto' ? (typeof autoRes === 'function' ? autoRes() : '1080') : r; };
const exportFps = () => localStorage.getItem('pcam.fps') || '30';
function pasteAttrs() {
  const o = sel && sel.kind === 'clip' && findSel(); if (!o || !clipAttrs) return status('Copy attributes from a clip first, then select another clip.');
  snap(true); const targets = [o, ...multi.filter(m => m.kind === 'clip').map(m => S.clips.find(c => c.id === m.id)).filter(Boolean)];
  targets.forEach(t => { Object.assign(t, JSON.parse(JSON.stringify(clipAttrs))); if (t.freeze) t.speed = 1; }); renderAll(); save(); status(`Attributes pasted to ${targets.length} clip${targets.length > 1 ? 's' : ''}.`);
}
function copyItem() { const o = findSel(); if (!o) return; clipboardItem = { kind: sel.kind, data: JSON.parse(JSON.stringify(o)) }; status('Copied. Ctrl+V pastes at the playhead.'); }
function pasteItem() {
  if (!clipboardItem) return; snap(true); const n = { ...JSON.parse(JSON.stringify(clipboardItem.data)), id: uid() };
  if (clipboardItem.kind === 'text') { const d = n.end - n.start; n.start = T; n.end = T + d; S.texts.push(n); }
  else if (clipboardItem.kind === 'aud') { n.start = T; S.audio.push(n); }
  else { const c = clipAt(T); S.clips.splice(c ? S.clips.indexOf(c) + 1 : S.clips.length, 0, n); }
  sel = { kind: clipboardItem.kind, id: n.id }; renderAll(); save();
}
// Q / W: trim the clip under the playhead so it starts / ends here (Premiere ripple trim)
function trimToPlayhead(which) {
  const c = clipAt(T); if (!c) return; snap(true);
  if (c.freeze) { const d = T - c._s; if (which === 'start') c.hold = Math.max(.1, c.hold - d); else c.hold = Math.max(.1, d); }
  else { const local = srcAt(c, T - c._s); const keepLow = c.reverse ? which === 'start' : which === 'end'; if (keepLow) { if (local - c.in > .05) c.out = local; } else if (c.out - local > .05) c.in = local; }
  layout(); if (which === 'start') seek(c._s); renderAll(); save();
}
function saveProjectFile() {
  const meta = Object.values(assets).map(a => ({ id: a.id, name: a.name, size: a.size, type: a.type, duration: a.duration }));
  const blob = new Blob([JSON.stringify({ app: 'PCAM', version: 2, S, meta }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `project-${new Date().toISOString().slice(0, 10)}.pcam.json`; a.click();
  status('Project saved. Your video files are not inside it — keep them; you re-import them after opening.');
}
async function openProjectFile(f) {
  try {
    const j = JSON.parse(await f.text()); if (!j.S) throw new Error('Not a PCAM project');
    snap(true); stop();
    // reuse files already loaded with the same name + size, otherwise mark as missing
    const idMap = {};
    for (const m of j.meta || []) {
      const have = Object.values(assets).find(a => a.name === m.name && a.size === m.size && !a.missing);
      if (have) idMap[m.id] = have.id; else { assets[m.id] = assets[m.id] || { ...m, missing: true }; idMap[m.id] = m.id; }
    }
    const fix = x => ({ ...x, asset: idMap[x.asset] || x.asset });
    S = { ...S, ...j.S, audio: (j.S.audio || []).map(fix), clips: (j.S.clips || []).map(fix) };
    sel = null; afterLoad(); save();
    status(Object.values(assets).some(a => a.missing) ? 'Project opened — re-import the same video files to relink them.' : 'Project opened.');
  } catch (e) { status('Could not open project: ' + e.message); }
}

/* ---------------- export ---------------- */
let rec = null, chunks = [];
async function exportVideo() {
  if (!S.clips.length) return status('Nothing to export yet.');
  stop(); exporting = true; resize();
  if (S.texts.some(x => x.behind) && segState !== 'ready') { await loadSegmenter(); }
  ensureAudio(); Object.values(assets).forEach(a => ensureAudio(a));
  const stream = draft.captureStream(+exportFps());
  recDest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  const mime = types.find(t => MediaRecorder.isTypeSupported(t));
  rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(12e6 * (+exportRes() / 1080) ** 2 * (+exportFps() > 30 ? 1.5 : 1)) }); chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  let done = false;
  rec.onstop = () => {
    if (done) return; done = true;
    const blob = new Blob(chunks, { type: mime }); const url = URL.createObjectURL(blob);
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a'); a.href = url; a.download = `pcam-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`; a.click();
    exporting = false; resize(); busy(false); status(`Exported ${ext.toUpperCase()} (${(blob.size / 1e6).toFixed(1)} MB) — check your Downloads.`);
    for (const f of HOOKS.exported) f(blob, a.download);
  };
  T = 0; activeClip = null; syncMedia(true);
  await new Promise(r => setTimeout(r, 400));
  busy(`Rendering ${exportRes()}p ${exportFps()}fps… plays through once in real time. Keep this tab visible.`);
  rec.start(250); play();
}
function finishExport() {
  if (!rec || rec.state !== 'recording') return;
  setTimeout(() => { rec.requestData(); rec.stop(); setTimeout(() => rec.onstop && rec.onstop(), 1500); }, 150);
}

/* ---------------- UI: timeline ---------------- */
let pps = 60; const TLG = 96; // timeline label gutter (px) — time 0 starts after the track names
function renderTimeline() {
  rippleApply();
  const tot = total(), width = Math.max((tot + 5) * pps, $('#tlscroll').clientWidth);
  $('#tlinner').style.width = width + 'px';
  const r = $('#ruler'); r.innerHTML = '';
  const step = pps > 120 ? .5 : pps > 40 ? 1 : pps > 18 ? 2 : 5;
  for (let t = 0; t < tot + 5; t += step) { const d = document.createElement('div'); d.className = 'tick'; d.style.left = t * pps + 'px'; d.textContent = (t % (step * 2) === 0 || step >= 2) ? fmt(t).slice(0, 5) : ''; r.appendChild(d); }
  S.notes.forEach(n => { const d = document.createElement('div'); d.className = 'note'; d.style.left = n.t * pps + 'px'; d.title = n.text; d.onpointerdown = e => { e.stopPropagation(); seek(n.t); }; r.appendChild(d); });
  S.markers.forEach(m => {
    const d = document.createElement('div'); d.className = 'mark'; d.style.left = m.t * pps + 'px'; d.style.background = m.color; d.title = (m.label || 'Marker') + ' — double-click: name/colour · right-click: delete';
    if (m.label) { const lb = document.createElement('span'); lb.textContent = m.label; d.appendChild(lb); }
    d.onpointerdown = e => { e.stopPropagation(); stop(); seek(m.t); };
    d.ondblclick = e => { e.stopPropagation(); const v = prompt('Marker name (add #2…#6 at the end to change colour):', m.label || ''); if (v == null) return; snap(true); const cm = v.match(/#([1-6])\s*$/); if (cm) m.color = MARK_COLORS[+cm[1] - 1]; m.label = v.replace(/#[1-6]\s*$/, '').trim(); renderTimeline(); save(); };
    d.oncontextmenu = e => { e.preventDefault(); snap(true); S.markers = S.markers.filter(x => x !== m); renderTimeline(); save(); };
    r.appendChild(d);
  });
  const tv = $('#trV'); tv.querySelectorAll('.blk').forEach(x => x.remove()); layout();
  tv.querySelector('.tname').innerHTML = 'VIDEO' + trackToggles('video', ['hide', 'mute', 'lock']);
  // layer lanes (overlays / PiP / shapes / blur boxes) — above the main video, top lane = front-most
  const lw = $('#trLwrap'); lw.innerHTML = '';
  const nl = S.layers.length;
  S.layers.slice().reverse().forEach((y, ri) => {
    const tr = document.createElement('div'); tr.className = 'track'; tr.style.height = '30px';
    tr.innerHTML = `<span class="tname">L${nl - ri}${ri === 0 ? trackToggles('layer', ['hide', 'lock']) : ''}</span>`;
    tr.appendChild(mkBlock('layer', y, y.start, y.end, (typeof layerLabel === 'function' ? layerLabel(y) : 'Layer'), ''));
    lw.appendChild(tr);
  });
  S.clips.forEach(c => {
    const a = assets[c.asset] || { name: '?' };
    const b = mkBlock('clip', c, c._s, c._e, `${c.freeze ? '❄ ' : ''}${itemName(c)}`, [c.freeze && 'freeze ' + (+c.hold).toFixed(1) + 's', c.look !== 'none' && LOOKS[c.look]?.label, COLOR_KEYS.some(k => c[k]) && 'colour', c.speed !== 1 && !c.freeze && c.speed + 'x', c.transition !== 'cut' && TRANSITIONS[c.transition], c.outro && c.outro !== 'none' && 'out: ' + OUTROS[c.outro]].filter(Boolean).join(' · '));
    tv.appendChild(b);
  });
  // text lanes
  const lanes = []; const sorted = [...S.texts].sort((a, b) => a.start - b.start);
  sorted.forEach(L => { let i = lanes.findIndex(end => end <= L.start + 1e-3); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = L.end; L._lane = i; });
  const wrap = $('#trTwrap'); wrap.innerHTML = '';
  const n = Math.max(1, lanes.length);
  for (let i = 0; i < n; i++) {
    const tr = document.createElement('div'); tr.className = 'track'; tr.style.height = '32px'; tr.innerHTML = `<span class="tname">TEXT ${i + 1}${i === 0 ? trackToggles('text', ['hide', 'lock']) : ''}</span>`;
    sorted.filter(L => L._lane === i).forEach(L => tr.appendChild(mkBlock('text', L, L.start, L.end, (L.behind ? '◐ ' : '') + L.text.replace(/\n/g, ' '), '')));
    wrap.appendChild(tr);
  }
  // audio lanes
  const alanes = []; const asorted = [...S.audio].sort((a, b) => a.start - b.start);
  asorted.forEach(x => { let i = alanes.findIndex(end => end <= x.start + 1e-3); if (i < 0) { i = alanes.length; alanes.push(0); } alanes[i] = x.start + audLen(x); x._lane = i; });
  const aw = $('#trAwrap'); aw.innerHTML = '';
  for (let i = 0; i < Math.max(1, alanes.length); i++) {
    const tr = document.createElement('div'); tr.className = 'track'; tr.style.height = '32px'; tr.innerHTML = `<span class="tname">AUDIO ${i + 1}${i === 0 ? trackToggles('audio', ['mute', 'lock']) : ''}</span>`;
    asorted.filter(x => x._lane === i).forEach(x => {
      const a = assets[x.asset] || { name: '?' };
      const b = mkBlock('aud', x, x.start, x.start + audLen(x), '♪ ' + itemName(x), '');
      const pk = peaks[x.asset];
      if (pk && pk.length) {
        const cv = document.createElement('canvas'); cv.className = 'wave'; const wpx = Math.max(6, Math.min(4000, audLen(x) * pps)); cv.width = wpx; cv.height = 24;
        const g = cv.getContext('2d'); g.fillStyle = '#fff';
        for (let px = 0; px < wpx; px++) { const v = pk[Math.floor((x.in + px / pps) * 50)] || 0; const hh = Math.max(1, v * 22); g.fillRect(px, 12 - hh / 2, 1, hh); }
        cv.style.width = '100%'; cv.style.height = '100%'; b.prepend(cv);
      } else if (a.url) getPeaks(a);
      tr.appendChild(b);
    });
    aw.appendChild(tr);
  }
  document.querySelectorAll('#tlinner [data-trk]').forEach(b => b.onpointerdown = e => {
    e.stopPropagation(); snap(true); const t = S.tracks[b.dataset.trk] = S.tracks[b.dataset.trk] || {}; t[b.dataset.f] = !t[b.dataset.f];
    renderTimeline(); syncAudio(); syncMedia(true); save();
  });
  for (const f of HOOKS.timeline) f();
  draw();
}
function trackToggles(trk, fl) {
  const t = S.tracks[trk] || {}, ic = { hide: ['◉', 'hide track'], mute: ['♪', 'mute track'], lock: ['⊡', 'lock track'] };
  return fl.map(f => `<b class="tt ${t[f] ? 'on' : ''}" data-trk="${trk}" data-f="${f}" title="${ic[f][1]}">${t[f] ? (f === 'hide' ? '○' : f === 'mute' ? '×' : '⊠') : ic[f][0]}</b>`).join('');
}
// magnetic snapping to the playhead, clip cuts and other items (Premiere / CapCut style)
function snapTime(t, self) {
  if (!$('#snapOn') || !$('#snapOn').checked) return t;
  layout();
  const pts = [0, T];
  S.clips.forEach(c => pts.push(c._s, c._e));
  S.texts.forEach(L => { if (L !== self) pts.push(L.start, L.end); });
  S.audio.forEach(x => { if (x !== self) pts.push(x.start, x.start + audLen(x)); });
  S.layers.forEach(y => { if (y !== self) pts.push(y.start, y.end); });
  S.markers.forEach(m => pts.push(m.t));
  if (typeof beatPoints === 'function') pts.push(...beatPoints());
  let best = t, bd = 9 / pps;
  for (const p of pts) { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p; } }
  return best;
}
function mkBlock(kind, obj, s, e, label, fx) {
  const b = document.createElement('div'); b.className = 'blk ' + (kind === 'clip' ? 'clip' : kind === 'aud' ? 'aud' : kind === 'layer' ? 'lay' : 'txt') + (isSel(obj.id) ? ' sel' : '');
  b.style.left = s * pps + 'px'; b.style.width = Math.max(6, (e - s) * pps) + 'px';
  const esc = String(label).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  b.innerHTML = `<div class="h l"></div>${esc}${fx ? `<div class="fx">${fx}</div>` : ''}<div class="h r"></div>`;
  // keyframe diamonds
  if (obj.kf) { const ts = new Set(); Object.values(obj.kf).forEach(ks => ks.forEach(k => ts.add(+k[0].toFixed(2)))); ts.forEach(t => { const d = document.createElement('i'); d.className = 'kfd'; d.style.left = (t * pps - 3) + 'px'; b.appendChild(d); }); }
  const trk = kind === 'clip' ? 'video' : kind === 'aud' ? 'audio' : kind;
  b.onpointerdown = ev => {
    ev.stopPropagation();
    if (ev.shiftKey || ev.ctrlKey || ev.metaKey) {   // multi-select
      if (sel && sel.id !== obj.id && !multi.some(m => m.id === sel.id)) multi.push(sel);
      const i = multi.findIndex(m => m.id === obj.id);
      if (i >= 0) multi.splice(i, 1); else if (!sel || sel.id !== obj.id) multi.push({ kind, id: obj.id });
      if (!sel) { sel = multi.shift() || null; }
      renderTimeline(); renderInspector(); status(`${1 + multi.length} items selected — Delete removes all, drag moves text / audio / layers together.`); return;
    }
    if (!isSel(obj.id)) multi = [];
    sel = { kind, id: obj.id }; renderInspector();
    document.querySelectorAll('.blk.sel').forEach(x => { if (!multi.length) x.classList.remove('sel'); }); b.classList.add('sel');
    if (S.tracks[trk] && S.tracks[trk].lock) { seek((ev.clientX - $('#tlinner').getBoundingClientRect().left) / pps); status('Track is locked — click ⊠ on the track name to unlock.'); return; }
    const mode = ev.target.classList.contains('l') ? 'l' : ev.target.classList.contains('r') ? 'r' : 'm';
    const x0 = ev.clientX, o = { ...obj }; let moved = false;
    const group = multi.length && mode === 'm' ? [sel, ...multi].map(m => listOf(m.kind).find(x => x.id === m.id)).filter(x => x && x !== obj && x.start !== undefined).map(x => [x, x.start, x.end]) : [];
    const rollNext = kind === 'clip' && mode === 'r' && ev.altKey ? S.clips[S.clips.indexOf(obj) + 1] : null, on = rollNext ? { ...rollNext } : null;
    snap(true);
    const mv = e2 => {
      const dt = (e2.clientX - x0) / pps; if (Math.abs(e2.clientX - x0) > 2) moved = true; if (!moved) return;
      if (kind === 'text' || kind === 'layer') {
        if (mode === 'l' && kind === 'layer' && obj.asset) { const d = clamp(snapTime(o.start + dt, obj), 0, o.end - .1) - o.start; obj.start = o.start + d; obj.in = Math.max(0, (o.in || 0) + d * (o.speed || 1)); obj.start = o.start + ((obj.in - (o.in || 0)) / (o.speed || 1)); renderTimelineLight(b, kind, obj); return; }
        if (mode === 'm') { let ns = snapTime(Math.max(0, o.start + dt), obj); const ne = snapTime(ns + (o.end - o.start), obj); if (ne !== ns + (o.end - o.start)) ns = ne - (o.end - o.start); ns = Math.max(0, ns); obj.start = ns; obj.end = ns + (o.end - o.start); }
        if (mode === 'l') obj.start = clamp(snapTime(o.start + dt, obj), 0, o.end - .1);
        if (mode === 'r') obj.end = Math.max(o.start + .1, snapTime(o.end + dt, obj));
        if (mode === 'm') group.forEach(([x, s0, e0]) => { const d = obj.start - o.start; x.start = Math.max(0, s0 + d); if (e0 !== undefined) x.end = x.start + (e0 - s0); });
      } else if (kind === 'aud') {
        const a = assets[obj.asset], len = o.out - o.in;
        if (mode === 'm') { let ns = snapTime(Math.max(0, o.start + dt), obj); const ne = snapTime(ns + len, obj); if (ne !== ns + len) ns = ne - len; obj.start = Math.max(0, ns); group.forEach(([x, s0, e0]) => { const d = obj.start - o.start; x.start = Math.max(0, s0 + d); if (e0 !== undefined) x.end = x.start + (e0 - s0); }); }
        if (mode === 'l') { const d = clamp(snapTime(o.start + dt, obj) - o.start, -o.in, len - .1); obj.in = o.in + d; obj.start = Math.max(0, o.start + d); }
        if (mode === 'r') obj.out = clamp(snapTime(o.start + len + dt, obj) - o.start + o.in, o.in + .1, a ? a.duration : o.out);
      } else if (obj.freeze) {
        if (mode === 'l' || mode === 'r') obj.hold = Math.max(.1, o.hold + (mode === 'r' ? dt : -dt));
        if (mode === 'm') { b.style.transform = `translateX(${e2.clientX - x0}px)`; b.style.zIndex = 5; return; }
      } else {
        const a = assets[obj.asset]; const sp = obj.speed || 1;
        if (mode === 'l') obj.in = clamp(o.in + dt * sp, 0, o.out - .1);
        if (mode === 'r' && rollNext && !rollNext.freeze) {   // roll edit: move the cut between two clips
          const nsp = rollNext.speed || 1, d = clamp(dt, Math.max((o.in + .1 - o.out) / sp, -(on.in) / nsp), Math.min((a.duration - o.out) / sp, (on.out - .1 - on.in) / nsp));
          obj.out = o.out + d * sp; rollNext.in = on.in + d * nsp;
        } else if (mode === 'r') obj.out = clamp(o.out + dt * sp, o.in + .1, a.duration);
        if (mode === 'm') { b.style.transform = `translateX(${e2.clientX - x0}px)`; b.style.zIndex = 5; return; }
      }
      renderTimelineLight(b, kind, obj);
    };
    const up = e2 => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      if (kind === 'clip' && mode === 'm' && moved) {
        const center = obj._s + clipLen(obj) / 2 + (e2.clientX - x0) / pps;
        const others = S.clips.filter(c => c !== obj); layout();
        let idx = others.findIndex(c => center < c._s + clipLen(c) / 2); if (idx < 0) idx = others.length;
        others.splice(idx, 0, obj); S.clips = others;
      }
      if (!moved) { undoStack.pop(); seek((ev.clientX - $('#tlinner').getBoundingClientRect().left) / pps); }
      renderAll(); save();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  return b;
}
function renderTimelineLight(b, kind, obj) {
  if (kind === 'text' || kind === 'layer') { b.style.left = obj.start * pps + 'px'; b.style.width = (obj.end - obj.start) * pps + 'px'; }
  else if (kind === 'aud') { b.style.left = obj.start * pps + 'px'; b.style.width = audLen(obj) * pps + 'px'; }
  else { layout(); b.style.width = clipLen(obj) * pps + 'px'; }
  renderInspectorTimes(); draw();
}

/* ---------------- UI: inspector ---------------- */
function field(label, html) { return `<div class="row"><label>${label}</label>${html}</div>`; }
function rng(key, min, max, step, val) { return `<input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${val}"><span class="v" data-v="${key}">${(+val).toFixed(step < 1 ? 2 : 0)}</span>`; }
function renderInspector() {
  const el = $('#inspector'); const o = findSel();
  if (!o) {
    el.innerHTML = captionPanel() + `<h3>Add text</h3><div class="chips">${Object.keys(TEXT_PRESETS).map(p => `<span class="chip" data-preset="${p}">${p}</span>`).join('')}</div>
      <div class="hint" style="margin-bottom:10px">Text appears at the playhead. Pause the video, pick a style, then drag it on the draft. <b>Behind subject</b> uses AI to tuck the words behind the person.</div>
      <h3>Whole video</h3>
      ${field('Film grain', rng('fx.grain', 0, 1, .05, S.fx.grain))}
      ${field('Vignette', rng('fx.vignette', 0, .9, .05, S.fx.vignette))}
      ${field('Cinema bars', rng('fx.letterbox', 0, 1, .05, S.fx.letterbox))}
      <h3>Export</h3>
      ${field('Resolution', `<select id="exRes">${[['auto', `Auto — match my clips (${exportPick() === 'auto' ? exportRes() : typeof autoRes === 'function' ? autoRes() : '1080'}p)`], ['1080', '1080p (full HD)'], ['720', '720p (smaller file)'], ['1440', '1440p (2K)'], ['2160', '2160p (4K)']].map(([v, l]) => `<option value="${v}" ${exportPick() === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
      ${field('Frame rate', `<select id="exFps">${['24', '30', '60'].map(v => `<option ${exportFps() === v ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
      <div class="row"><button class="small" id="bSaveP">Save project file</button><button class="small" id="bOpenP">Open project file</button></div>
      <h3>Silence cutter</h3>
      ${field('Threshold dB', `<input type="number" id="silDb" value="${localStorage.getItem('cd.silDb') || -38}" step="1">`)}
      <div class="hint">Select a talking clip, then press <b>✦ Cut silences</b> in the timeline bar. Lower dB = keeps quieter speech.</div>
      <h3>Shortcuts</h3><div class="hint"><kbd>Space</kbd> play/pause · <kbd>S</kbd> split · <kbd>T</kbd> text · <kbd>N</kbd> note · <kbd>Del</kbd> delete · <kbd>←</kbd><kbd>→</kbd> frame · <kbd>J</kbd><kbd>K</kbd><kbd>L</kbd> back / pause / play · <kbd>Q</kbd><kbd>W</kbd> trim to playhead · <kbd>F</kbd> freeze · <kbd>Ctrl+C</kbd>/<kbd>V</kbd> copy / paste · <kbd>Ctrl+Shift+V</kbd> paste attributes · <kbd>+</kbd><kbd>-</kbd> timeline zoom · <kbd>Ctrl+Z</kbd> undo</div>`;
    el.querySelectorAll('[data-preset]').forEach(c => c.onclick = () => addText(c.dataset.preset));
    const sd = $('#silDb'); sd.onchange = () => localStorage.setItem('cd.silDb', sd.value);
    $('#exRes').onchange = e => localStorage.setItem('pcam.res', e.target.value);
    $('#exFps').onchange = e => localStorage.setItem('pcam.fps', e.target.value);
    $('#bSaveP').onclick = saveProjectFile; $('#bOpenP').onclick = () => $('#projFile').click();
    wireCaptionPanel(el);
  } else if (sel.kind === 'clip') {
    const a = assets[o.asset] || {};
    const sel2 = (k, obj) => `<select data-k="${k}">${Object.entries(obj).map(([v, l]) => `<option value="${v}" ${(o[k] || Object.keys(obj)[0]) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    el.innerHTML = `<h3>${o.freeze ? 'Freeze frame' : 'Clip'} · ${esc(itemName(o))}</h3>
      <div class="row"><button class="small" id="copyA">Copy attributes</button><button class="small" id="pasteA" ${clipAttrs ? '' : 'disabled'}>Paste attributes</button></div>
      <h3>Look</h3>
      <div class="chips">${Object.entries(LOOKS).map(([k, v]) => `<span class="chip ${o.look === k ? 'on' : ''}" data-look="${k}">${v.label}</span>`).join('')}</div>
      <h3>Colour</h3>
      ${field('Exposure', rng('bright', -.5, .5, .01, o.bright || 0))}
      ${field('Contrast', rng('contrast', -.5, .8, .01, o.contrast || 0))}
      ${field('Saturation', rng('sat', -1, 1, .01, o.sat || 0))}
      ${field('Temperature', rng('temp', -1, 1, .01, o.temp || 0))}
      ${field('Tint', rng('tint', -1, 1, .01, o.tint || 0))}
      ${field('Hue shift', rng('hue', -180, 180, 1, o.hue || 0))}
      ${field('Fade (lift)', rng('fade', 0, .8, .01, o.fade || 0))}
      <div class="row"><button class="small" id="resetC">Reset colour</button><button class="small" id="applyAll">Look + colour → all clips</button></div>
      <h3>Effects</h3>
      ${field('Blur', rng('blurAmt', 0, 30, .5, o.blurAmt || 0))}
      ${field('RGB split', rng('rgb', 0, 1, .01, o.rgb || 0))}
      ${field('Camera shake', rng('shake', 0, 1, .01, o.shake || 0))}
      <h3>Transform</h3>
      ${field('Frame fill', sel2('fit', FITS))}
      ${field('Zoom start', rng('zoom', .5, 3, .01, o.zoom ?? 1))}
      ${field('Zoom end', rng('zoomEnd', .5, 3, .01, o.zoomEnd ?? o.zoom ?? 1))}
      ${field('Pan X', rng('panX', -1, 1, .01, o.panX || 0))}
      ${field('Pan Y', rng('panY', -1, 1, .01, o.panY || 0))}
      ${field('Rotate', rng('rotate', -180, 180, 1, o.rotate || 0))}
      ${field('Flip', `<label class="hint"><input type="checkbox" data-k="flipX" ${o.flipX ? 'checked' : ''}> horizontal</label> <label class="hint"><input type="checkbox" data-k="flipY" ${o.flipY ? 'checked' : ''}> vertical</label>`)}
      ${field('Slow push-in', `<input type="checkbox" data-k="kenburns" ${o.kenburns ? 'checked' : ''}>`)}
      <div class="hint" style="margin-bottom:6px">Zoom start → end animates across the clip (a 2-point keyframe).</div>
      <h3>Transitions</h3>
      ${field('In', sel2('transition', TRANSITIONS))}
      ${field('Out', sel2('outro', OUTROS))}
      ${o.freeze ? `<h3>Hold</h3>${field('Length (s)', `<input type="number" step=".1" min=".1" data-k="hold" value="${(+o.hold).toFixed(1)}">`)}` : `
      <h3>Speed &amp; sound</h3>
      ${field('Speed', rng('speed', .1, 8, .05, o.speed))}
      ${field('Speed ramp', sel2('ramp', RAMPS))}
      ${field('Reverse', `<input type="checkbox" data-k="reverse" ${o.reverse ? 'checked' : ''}> <span class="hint">${o.reverse ? (typeof revState === 'function' ? revState(o) : '') : 'play backwards'}</span>`)}
      <div class="chips">${[.25, .5, 1, 1.5, 2, 4].map(v => `<span class="chip ${+o.speed === v ? 'on' : ''}" data-speed="${v}">${v}x</span>`).join('')}</div>
      ${field('Volume', rng('volume', 0, 2, .05, o.volume ?? 1))}
      ${field('Mute', `<input type="checkbox" data-k="mute" ${o.mute ? 'checked' : ''}>`)}
      <h3>Trim</h3>
      ${field('In (s)', `<input type="number" step=".01" data-k="in" value="${o.in.toFixed(2)}">`)}
      ${field('Out (s)', `<input type="number" step=".01" data-k="out" value="${o.out.toFixed(2)}">`)}`}
      <div class="row"><button class="small" id="dup">Duplicate</button>${o.freeze ? '' : '<button class="small" id="frz">❄ Freeze here</button>'}</div>
      <div class="hint">Trim to playhead: <kbd>Q</kbd> start · <kbd>W</kbd> end</div>`;
    el.querySelectorAll('[data-look]').forEach(c => c.onclick = () => { snap(true); o.look = c.dataset.look; renderAll(); save(); });
    el.querySelectorAll('[data-speed]').forEach(c => c.onclick = () => { snap(true); o.speed = +c.dataset.speed; renderAll(); save(); });
    $('#dup').onclick = () => { snap(true); const n = { ...o, id: uid() }; S.clips.splice(S.clips.indexOf(o) + 1, 0, n); renderAll(); save(); };
    if ($('#frz')) $('#frz').onclick = freezeFrame;
    $('#applyAll').onclick = () => { snap(true); S.clips.forEach(c => { c.look = o.look; COLOR_KEYS.forEach(k => c[k] = o[k]); }); renderAll(); save(); status('Look and colour applied to every clip.'); };
    $('#resetC').onclick = () => { snap(true); COLOR_KEYS.forEach(k => delete o[k]); o.look = 'none'; renderAll(); save(); };
    $('#copyA').onclick = () => { clipAttrs = {}; ATTR_KEYS.forEach(k => { if (o[k] !== undefined) clipAttrs[k] = o[k]; }); renderInspector(); status('Attributes copied. Select another clip → Paste attributes (Ctrl+Shift+V).'); };
    $('#pasteA').onclick = pasteAttrs;
  } else if (sel.kind === 'aud') {
    const a = assets[o.asset] || {};
    el.innerHTML = `<h3>Audio · ${esc(itemName(o))}</h3>
      ${field('Volume', rng('volume', 0, 2, .05, o.volume ?? 1))}
      ${field('Mute', `<input type="checkbox" data-k="mute" ${o.mute ? 'checked' : ''}>`)}
      ${field('Fade in (s)', rng('fadeIn', 0, 5, .1, o.fadeIn || 0))}
      ${field('Fade out (s)', rng('fadeOut', 0, 5, .1, o.fadeOut || 0))}
      ${field('Duck speech', rng('duck', 0, .9, .05, o.duck || 0))}
      <div class="hint" style="margin-bottom:8px">Duck lowers this track while captions (speech) are on screen. Generate captions first.</div>
      <h3>Timing</h3>
      ${field('Starts at (s)', `<input type="number" step=".05" data-k="start" value="${o.start.toFixed(2)}">`)}
      ${field('In (s)', `<input type="number" step=".01" data-k="in" value="${o.in.toFixed(2)}">`)}
      ${field('Out (s)', `<input type="number" step=".01" data-k="out" value="${o.out.toFixed(2)}">`)}
      <div class="row"><button class="small" id="toPh">Start at playhead</button><button class="small" id="dupA">Duplicate</button><button class="small" id="fitA">Fit to video</button></div>`;
    $('#toPh').onclick = () => { snap(true); o.start = T; renderAll(); save(); };
    $('#dupA').onclick = () => { snap(true); const n = { ...o, id: uid(), start: o.start + audLen(o) }; S.audio.push(n); sel = { kind: 'aud', id: n.id }; renderAll(); save(); };
    $('#fitA').onclick = () => { snap(true); const v = layout(); o.out = clamp(o.in + v - o.start, o.in + .1, a.duration || o.out); renderAll(); save(); };
  } else {
    el.innerHTML = `<h3>Text</h3>
      <textarea data-k="text" rows="3">${o.text.replace(/</g, '&lt;')}</textarea>
      <div class="chips" style="margin-top:6px">${Object.keys(TEXT_PRESETS).map(p => `<span class="chip ${o.preset === p ? 'on' : ''}" data-restyle="${p}">${p}</span>`).join('')}</div>
      ${field('Behind subject', `<input type="checkbox" data-k="behind" ${o.behind ? 'checked' : ''}> <span class="hint">${segState === 'ready' ? 'AI cutout on' : segState === 'loading' ? 'loading AI…' : ''}</span>`)}
      ${field('Font', `<select data-k="font">${FONTS.map(f => `<option ${o.font === f ? 'selected' : ''}>${f}</option>`).join('')}</select>`)}
      ${field('Size', rng('size', 16, 420, 1, o.size))}
      ${field('Weight', `<select data-k="weight">${[400, 600, 800, 900].map(w => `<option ${+o.weight === w ? 'selected' : ''}>${w}</option>`).join('')}</select>`)}
      ${field('Colour', `<input type="color" data-k="color" value="${o.color}"> <label class="hint"><input type="checkbox" data-k="italic" ${o.italic ? 'checked' : ''}> italic</label>`)}
      ${field('Opacity', rng('opacity', 0, 1, .01, o.opacity ?? 1))}
      ${field('Blur', rng('blur', 0, 20, .5, o.blur || 0))}
      ${field('Outline', rng('stroke', 0, 14, .5, o.stroke || 0) + `<input type="color" data-k="strokeColor" value="${o.strokeColor}">`)}
      ${field('Shadow', rng('shadow', 0, 40, 1, o.shadow || 0))}
      ${field('Letter space', rng('spacing', -10, 30, 1, o.spacing || 0))}
      ${field('Rotate', rng('rot', -30, 30, 1, o.rot || 0))}
      ${field('Box', `<select data-k="bg"><option value="none">none</option><option value="box" ${o.bg === 'box' ? 'selected' : ''}>box</option></select><input type="color" data-k="boxColor" value="${o.boxColor}">`)}
      ${field('Align', `<select data-k="align">${['left', 'center', 'right'].map(a => `<option ${o.align === a ? 'selected' : ''}>${a}</option>`).join('')}</select>`)}
      ${field('Animation', `<select data-k="anim">${Object.entries(ANIMS).map(([k, v]) => `<option value="${k}" ${o.anim === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
      ${field('Highlight', `<input type="color" data-k="hl" value="${o.hl || '#ffd23d'}"> <span class="hint">word-by-word</span>`)}
      ${field('X', rng('x', 0, 1, .005, o.x))}
      ${field('Y', rng('y', 0, 1, .005, o.y))}
      <h3>Timing</h3>
      ${field('Start (s)', `<input type="number" step=".05" data-k="start" value="${o.start.toFixed(2)}">`)}
      ${field('End (s)', `<input type="number" step=".05" data-k="end" value="${o.end.toFixed(2)}">`)}
      <div class="row"><button class="small" id="toPh">Start at playhead</button><button class="small" id="dupT">Duplicate</button></div>
      ${o.auto ? '<div class="row"><button class="small acc" id="capAll" style="flex:1">Use this style for all captions</button></div><div class="hint">Tip: click empty space on the timeline to see the caption style panel (font / size for all).</div>' : ''}`;
    if (o.auto) $('#capAll').onclick = () => { snap(true); restyleCaptions({ ...pick(o), preset: o.preset }); renderAll(); save(); status('Applied this style to every caption.'); };
    el.querySelectorAll('[data-restyle]').forEach(c => c.onclick = () => { snap(true); const keep = { text: o.text, start: o.start, end: o.end, id: o.id }; Object.assign(o, TEXT_DEFAULT, TEXT_PRESETS[c.dataset.restyle], keep, { preset: c.dataset.restyle }); if (o.behind) loadSegmenter(); renderAll(); save(); });
    $('#toPh').onclick = () => { snap(true); const d = o.end - o.start; o.start = T; o.end = T + d; renderAll(); save(); };
    $('#dupT').onclick = () => { snap(true); const n = { ...o, id: uid(), start: o.end, end: o.end + (o.end - o.start) }; S.texts.push(n); sel = { kind: 'text', id: n.id }; renderAll(); save(); };
  }
  el.querySelectorAll('[data-k]').forEach(inp => {
    const k = inp.dataset.k;
    const h = () => {
      snap();
      let v = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' || inp.type === 'number' ? +inp.value : inp.value;
      if (k.startsWith('fx.')) S.fx[k.slice(3)] = v; else { const tgt = findSel(); if (k === 'weight') v = +v; if (!kfSet(tgt, sel.kind, k, v)) tgt[k] = v; if (k === 'behind' && v) loadSegmenter(); for (const m of multi) { const o2 = listOf(m.kind).find(x => x.id === m.id); if (o2 && m.kind === sel.kind && !['start', 'end', 'in', 'out', 'text'].includes(k)) o2[k] = v; } }
      const sv = el.querySelector(`[data-v="${k}"]`); if (sv) sv.textContent = (+v).toFixed(+inp.step < 1 ? 2 : 0);
      if (['start', 'end', 'in', 'out', 'speed', 'text', 'look', 'transition', 'outro', 'behind', 'hold', 'ramp', 'reverse'].includes(k)) { renderTimeline(); if (k === 'reverse' || k === 'ramp') renderInspector(); } else draw();
      save();
    };
    inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'checkbox' || inp.type === 'color' ? 'change' : 'input', h);
    if (inp.type === 'color') inp.addEventListener('input', h);
  });
  decorateKf(el);
}
// ◆ buttons next to sliders that can be animated
function decorateKf(el) {
  const o = findSel(); if (!o || !sel) return; const props = KF_PROPS[sel.kind]; if (!props) return;
  const local = itemLocal(o, sel.kind), ev = kfEval(o, local);
  el.querySelectorAll('input[type=range][data-k]').forEach(inp => {
    const k = inp.dataset.k; if (!props.includes(k)) return;
    const ks = o.kf && o.kf[k], here = ks && ks.some(x => Math.abs(x[0] - local) < 1 / 50);
    if (ks && ks.length) { inp.value = ev[k]; const sv = el.querySelector(`[data-v="${k}"]`); if (sv) sv.textContent = (+ev[k]).toFixed(+inp.step < 1 ? 2 : 0); }
    const b = document.createElement('button'); b.className = 'kfb' + (here ? ' on' : ks && ks.length ? ' some' : '');
    b.textContent = '◆'; b.title = here ? 'Remove keyframe here' : 'Add keyframe at the playhead (animate this setting)';
    b.onclick = () => { snap(true); kfToggle(o, sel.kind, k); renderInspector(); renderTimeline(); save(); };
    inp.parentNode.appendChild(b);
  });
  if (o.kf && Object.keys(o.kf).length) {
    const row = document.createElement('div'); row.className = 'row';
    row.innerHTML = `<span class="hint" style="flex:1">◆ animated: ${Object.keys(o.kf).join(', ')}</span><button class="small" id="kfPrev">◀◆</button><button class="small" id="kfNext">◆▶</button><button class="small" id="kfClear">Clear</button>`;
    el.prepend(row);
    const times = [...new Set(Object.values(o.kf).flat().map(x => x[0]))].sort((a, b) => a - b), base = sel.kind === 'clip' ? o._s : o.start;
    row.querySelector('#kfPrev').onclick = () => { const t = [...times].reverse().find(x => x < local - 1e-3); if (t != null) { stop(); seek(base + t); renderInspector(); } };
    row.querySelector('#kfNext').onclick = () => { const t = times.find(x => x > local + 1e-3); if (t != null) { stop(); seek(base + t); renderInspector(); } };
    row.querySelector('#kfClear').onclick = () => { snap(true); delete o.kf; renderInspector(); renderTimeline(); save(); };
  }
}
let kfRefresh;
function renderInspectorTimes() {
  const o = findSel(); if (!o) return;
  for (const k of ['start', 'end', 'in', 'out']) { const i = $(`#inspector [data-k="${k}"]`); if (i && document.activeElement !== i && o[k] !== undefined) i.value = (+o[k]).toFixed(2); }
  if (o.kf && !playing) { clearTimeout(kfRefresh); kfRefresh = setTimeout(() => { if (document.activeElement && document.activeElement.matches('#inspector input')) return; renderInspector(); }, 120); }
}

/* ---------------- UI: bin + notes ---------------- */
function renderBin() {
  const b = $('#bin'); b.innerHTML = '';
  Object.values(assets).forEach(a => {
    const d = document.createElement('div'); d.className = 'asset' + (a.missing ? ' missing' : '');
    d.innerHTML = `<div style="min-width:0"><div class="nm">${esc(assetName(a))}</div><div class="meta">${a.missing ? 're-import this file to relink' : (a.duration || 0).toFixed(1) + 's · ' + a.type + ' · click to add'}</div></div>`;
    if (a.thumb) d.prepend(a.thumb); else { const c = document.createElement('canvas'); d.prepend(c); }
    d.onclick = () => { if (a.missing) return $('#file').click(); snap(true); S.clips.push(newClip(a)); renderAll(); save(); };
    b.appendChild(d);
  });
}
function renderNotes() {
  const n = $('#notes'); n.innerHTML = S.notes.length ? '' : '<div class="hint">Pause anywhere and jot what to change. Then “Send to Claude” and I’ll apply them.</div>';
  S.notes.forEach(x => {
    const d = document.createElement('div'); d.className = 'note-item' + (x.done ? ' done' : '');
    d.innerHTML = `<span class="t">${fmt(x.t).slice(0, 5)}</span><span class="tx"></span><span class="x" title="done">✓</span>`;
    d.querySelector('.tx').textContent = x.text;
    d.querySelector('.t').onclick = () => seek(x.t);
    d.querySelector('.x').onclick = () => { snap(true); x.done = !x.done; renderNotes(); save(); };
    d.ondblclick = () => { snap(true); S.notes = S.notes.filter(y => y !== x); renderNotes(); renderTimeline(); save(); };
    n.appendChild(d);
  });
}
function renderAll() { renderBin(); renderNotes(); renderTimeline(); renderInspector(); }
function status(s) { $('#status').textContent = s; }
function busy(s) { $('#busy').style.display = s ? 'flex' : 'none'; if (s) $('#busyText').textContent = s; }
function modal(title, hint, text, ok) {
  $('#mTitle').textContent = title; $('#mHint').textContent = hint; $('#mText').value = text; $('#modal').style.display = 'flex';
  $('#mOk').onclick = () => { try { ok($('#mText').value); $('#modal').style.display = 'none'; } catch (e) { alert(e.message); } };
}

/* ---------------- canvas drag for text ---------------- */
draft.addEventListener('pointerdown', e => {
  const r = draft.getBoundingClientRect(); const px = (e.clientX - r.left) * W / r.width, py = (e.clientY - r.top) * H / r.height;
  const hit = Object.entries(textBoxes).reverse().find(([, b]) => px > b.x - 10 && px < b.x + b.w + 10 && py > b.y - 10 && py < b.y + b.h + 10);
  if (!hit) { sel = null; renderInspector(); renderTimeline(); return; }
  let L = S.texts.find(x => x.id === hit[0]), kind = 'text';
  if (!L) { L = S.layers.find(x => x.id === hit[0]); kind = 'layer'; }
  if (!L) return;
  sel = { kind, id: L.id }; multi = []; renderInspector(); renderTimeline();
  if (S.tracks[kind] && S.tracks[kind].lock) return;
  snap(true); const cur = kfEval(L, T - L.start), ox = cur.x, oy = cur.y, b0 = hit[1];
  // drag the bottom-right corner of a layer to resize it
  const corner = kind === 'layer' && Math.abs(px - (b0.x + b0.w)) < 14 * W / r.width && Math.abs(py - (b0.y + b0.h)) < 14 * H / r.height, os = cur.scale || .4, ow = cur.w, oh = cur.h;
  const setP = (k, v) => { if (!kfSet(L, kind, k, v)) L[k] = v; };
  const mv = e2 => {
    if (corner) { const f = clamp(1 + ((e2.clientX - e.clientX) / r.width) / Math.max(.05, b0.w / W), .05, 10); if (L.type === 'censor' || L.type === 'shape') { setP('w', clamp(ow * f, .01, 2)); setP('h', clamp(oh * (1 + ((e2.clientY - e.clientY) / r.height) / Math.max(.05, b0.h / H)), .01, 2)); } else setP('scale', clamp(os * f, .02, 3)); draw(); return; }
    let nx = clamp(ox + (e2.clientX - e.clientX) / r.width, -.5, 1.5), ny = clamp(oy + (e2.clientY - e.clientY) / r.height, -.5, 1.5);
    if (Math.abs(nx - .5) < .015) nx = .5; if (Math.abs(ny - .5) < .015 && kind === 'layer') ny = .5;
    setP('x', nx); setP('y', ny); draw(); };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); renderInspector(); save(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
draft.addEventListener('wheel', e => {
  const o = sel && sel.kind === 'layer' && findSel(); if (!o) return; e.preventDefault();
  const cur = kfEval(o, T - o.start), f = e.deltaY < 0 ? 1.05 : 1 / 1.05; snap();
  if (o.type === 'censor' || o.type === 'shape') { if (!kfSet(o, 'layer', 'w', cur.w * f)) o.w = cur.w * f; if (!kfSet(o, 'layer', 'h', cur.h * f)) o.h = cur.h * f; }
  else if (!kfSet(o, 'layer', 'scale', clamp(cur.scale * f, .02, 3))) o.scale = clamp(cur.scale * f, .02, 3);
  draw(); save(); clearTimeout(kfRefresh); kfRefresh = setTimeout(renderInspector, 150);
}, { passive: false });
draft.addEventListener('dblclick', () => { const t = $('#inspector textarea'); if (t) { t.focus(); t.select(); } });

/* ---------------- wiring ---------------- */
$('#bImport').onclick = $('#drop').onclick = () => $('#file').click();
$('#file').onchange = e => { const fs = [...e.target.files]; if (fs.length) status(`Opening ${fs.length} file${fs.length > 1 ? 's' : ''}…`); addFiles(fs); e.target.value = ''; };
['dragover', 'dragenter'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); $('#drop').classList.add('hover'); }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); $('#drop').classList.remove('hover'); }));
document.addEventListener('drop', e => addFiles([...e.dataTransfer.files]));
$('#bPlay').onclick = () => playing ? stop() : play();
$('#bStart').onclick = () => { stop(); seek(0); };
$('#bBack').onclick = () => { stop(); seek(T - 1 / 30); };
$('#bFwd').onclick = () => { stop(); seek(T + 1 / 30); };
$('#bSplit').onclick = split; $('#bDel').onclick = del; $('#bText').onclick = () => addText();
$('#bSilence').onclick = cutSilences;
$('#bFreeze').onclick = freezeFrame;
$('#rippleOn').onchange = e => { S.ripple = e.target.checked; save(); };
$('#bMark').onclick = () => addMarker();
$('#bMusic').onclick = () => $('#musicFile').click();
$('#musicFile').onchange = e => { addFiles([...e.target.files], { asAudio: true, start: T }); e.target.value = ''; };
$('#bVo').onclick = startVoiceover;
$('#projFile').onchange = e => { const f = e.target.files[0]; if (f) openProjectFile(f); e.target.value = ''; };
$('#bCaps').onclick = autoCaptions;
$('#bSrt').onclick = () => $('#srtFile').click();
$('#srtFile').onchange = async e => { const f = e.target.files[0]; if (!f) return; const cues = parseSrt(await f.text()); snap(true);
  cues.forEach(c => S.texts.push({ ...TEXT_DEFAULT, ...TEXT_PRESETS['Word pop'], preset: 'Word pop', id: uid(), ...c })); renderAll(); save(); status(`Imported ${cues.length} captions.`); e.target.value = ''; };
$('#bNote').onclick = () => { addNote($('#noteIn').value.trim()); $('#noteIn').value = ''; };
$('#noteIn').onkeydown = e => { if (e.key === 'Enter') $('#bNote').click(); e.stopPropagation(); };
$('#bUndo').onclick = undo; $('#bRedo').onclick = redo;
$('#aspect').onchange = e => { snap(true); S.aspect = e.target.value; resize(); save(); };
$('#quality').onchange = e => { quality = +e.target.value; resize(); };
$('#showRaw').onchange = e => { $('#rawWrap').style.display = e.target.checked ? '' : 'none'; };
$('#zoom').oninput = e => { pps = +e.target.value; renderTimeline(); };
$('#bExport').onclick = exportVideo;
$('#bClaude').onclick = () => { const j = exportForClaude(); navigator.clipboard?.writeText(j).catch(() => {}); modal('Send to Claude', 'Copied to your clipboard. Paste it into the chat with Claude and say what you want changed (your notes are included).', j, () => {}); };
$('#bApply').onclick = () => modal("Apply Claude's edit", 'Paste the JSON Claude gave you. It replaces clips/text/effects (your files stay loaded).', '', applyFromClaude);
$('#mCancel').onclick = () => $('#modal').style.display = 'none';
$('#ruler').onpointerdown = e => {
  const r = $('#tlinner').getBoundingClientRect(); stop(); seek((e.clientX - r.left) / pps);
  const mv = e2 => seek((e2.clientX - r.left) / pps); const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
};
$('#tlscroll').onpointerdown = e => { if (e.target.closest('.blk')) return; const r = $('#tlinner').getBoundingClientRect(); seek((e.clientX - r.left) / pps); sel = null; renderInspector(); renderTimeline(); };
document.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select') && !(e.key === 'Escape')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { if (sel) { e.preventDefault(); copyItem(); } return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); e.shiftKey ? pasteAttrs() : pasteItem(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveProjectFile(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'j') { stop(); seek(T - 2); return; }
  if (k === 'k') { stop(); return; }
  if (k === 'l') { if (!playing) play(); return; }
  if (k === 'q') { trimToPlayhead('start'); return; }
  if (k === 'w') { trimToPlayhead('end'); return; }
  if (k === 'f') { freezeFrame(); return; }
  if (e.key === '+' || e.key === '=') { pps = Math.min(300, pps * 1.25); $('#zoom').value = pps; renderTimeline(); return; }
  if (e.key === '-') { pps = Math.max(10, pps / 1.25); $('#zoom').value = pps; renderTimeline(); return; }
  if (e.key === ' ') { e.preventDefault(); playing ? stop() : play(); }
  else if (e.key === 's' || e.key === 'S') split();
  else if (e.key === 't' || e.key === 'T') addText();
  else if (e.key === 'n' || e.key === 'N') { stop(); const t = prompt(`Note at ${fmt(T)}:`); if (t) addNote(t); }
  else if (e.key === 'Delete' || e.key === 'Backspace') del();
  else if (e.key === 'ArrowLeft') { stop(); seek(T - (e.shiftKey ? 1 : 1 / 30)); }
  else if (e.key === 'ArrowRight') { stop(); seek(T + (e.shiftKey ? 1 : 1 / 30)); }
  else if (e.key === 'Home') { stop(); seek(0); }
  else if (e.key === 'Escape') { sel = null; multi = []; renderAll(); }
  else if (e.key === 'm' || e.key === 'M') addMarker();
  else if (e.key === '[') jumpMarker(-1);
  else if (e.key === ']') jumpMarker(1);
  else if (e.key === 'ArrowUp') { e.preventDefault(); jumpEdit(-1); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); jumpEdit(1); }
});
addEventListener('resize', () => renderTimeline());

/* ---------------- boot ---------------- */
(async function boot() {
  try {
    const saved = JSON.parse(localStorage.getItem('clipdraft.project') || 'null');
    if (saved && saved.S) { S = { ...S, ...saved.S }; S.audio = S.audio || []; saved.meta.forEach(m => assets[m.id] = { ...m, missing: true }); }
  } catch (e) { }
  S.layers = S.layers || []; S.markers = S.markers || []; S.tracks = S.tracks || {}; $('#rippleOn').checked = !!S.ripple;
  $('#aspect').value = S.aspect;
  // dev/test: ?load=a.mp4,b.mp4 loads files served next to the app
  const q = new URLSearchParams(location.search).get('load');
  if (q) {
    if (q.includes('fresh')) { S = { aspect: '9:16', clips: [], texts: [], audio: [], layers: [], markers: [], tracks: {}, notes: [], fx: { grain: 0, vignette: 0, letterbox: 0 } }; for (const k in assets) delete assets[k]; }
    for (const n of q.split(',').filter(x => x !== 'fresh')) { const b = await (await fetch(n)).blob(); addFiles([new File([b], n.split('/').pop(), { type: b.type || 'video/mp4' })]); }
  }
  await Promise.all(FONTS.map(f => document.fonts.load(`40px "${f}"`).catch(() => {})));
  await document.fonts.load('italic 900 40px "Playfair Display"').catch(() => {});
  await document.fonts.load('italic 40px "Instrument Serif"').catch(() => {});
  resize(); renderAll();
  if (Object.values(assets).some(a => a.missing)) status('Project restored — re-import your clips (same files) to relink them.');
  if (S.texts.some(x => x.behind)) loadSegmenter();
  requestAnimationFrame(tick);
})();
