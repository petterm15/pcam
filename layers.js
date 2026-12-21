/* PCAM — layers: video / image overlays (picture-in-picture, logos, split screen), shapes,
   blur / pixelate boxes (with automatic face tracking), green screen, AI background removal,
   stickers and a progress bar. Layers sit above the main video; the top lane is in front. */
'use strict';

const BLENDS = { 'source-over': 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', lighten: 'Lighten', darken: 'Darken', 'soft-light': 'Soft light', 'hard-light': 'Hard light', difference: 'Difference', 'color-dodge': 'Colour dodge', luminosity: 'Luminosity' };
const LAYER_ANIMS = { none: 'None', fade: 'Fade', pop: 'Pop', slideL: 'Slide from left', slideR: 'Slide from right', slideU: 'Slide up', slideD: 'Slide down', zoom: 'Zoom in', spin: 'Spin' };
const SHAPES = { rect: 'Rectangle', circle: 'Circle / ellipse', arrow: 'Arrow', line: 'Line', star: 'Star', heart: 'Heart' };
const MASKS = { none: 'None', rounded: 'Rounded corners', circle: 'Circle', heart: 'Heart', star: 'Star' };
const STICKERS = ['😂', '🔥', '😍', '😱', '👀', '💀', '🙏', '👏', '💯', '✨', '❤️', '👉', '👇', '✅', '❌', '⚠️', '🎉', '🤯', '😎', '🥲', '📍', '💰', '⭐', '🚀'];
const LAYER_DEF = { x: .5, y: .5, scale: .4, w: .4, h: .25, rot: 0, opacity: 1, blend: 'source-over', animIn: 'fade', animOut: 'fade', look: 'none', mask: 'none', radius: .08, feather: 0, border: 0, borderColor: '#ffffff', shadow: 0, flipX: false, key: false, keyColor: '#00ff00', keySim: .3, keySmooth: .08, keySpill: true, cutout: false, volume: 1, mute: false, speed: 1, in: 0, fill: '#ffffff', fillOn: true, stroke: 0, strokeColor: '#ffffff', mode: 'blur', amount: .5, follow: 'none', ellipse: false, blurAmt: 0 };

function layerLabel(y) {
  if (y.type === 'shape') return '◇ ' + (SHAPES[y.shape] || 'Shape');
  if (y.type === 'censor') return (y.follow === 'faces' ? '☺ ' : '▦ ') + (y.follow === 'faces' ? 'Blur faces' : y.mode === 'pixelate' ? 'Pixelate' : y.mode === 'black' ? 'Black box' : 'Blur box');
  const a = assets[y.asset]; return (a && a.type === 'image' ? '▣ ' : '⧉ ') + (a ? a.name : 'missing file') + (y.key ? ' · green screen' : '') + (y.cutout ? ' · no bg' : '') + (y.behind ? ' · behind' : '');
}

/* ---------------- creating layers ---------------- */
function newLayer(type, extra = {}) {
  return { ...JSON.parse(JSON.stringify(LAYER_DEF)), id: uid(), type, start: T, end: T + 3, ...extra };
}
function addMediaLayer(a, at = T) {
  const isImg = a.type === 'image', vidEnd = layout();
  const y = newLayer('media', { asset: a.id, start: at, end: isImg ? (vidEnd > at + .5 ? vidEnd : at + 3) : at + (a.duration || 3), x: .72, y: .24, scale: isImg ? .28 : .42, mask: isImg ? 'none' : 'rounded', shadow: isImg ? 0 : 14, animIn: 'pop', animOut: 'fade' });
  S.layers.push(y); sel = { kind: 'layer', id: y.id }; multi = []; renderAll(); save();
  status(`${a.name} added as a layer. Drag it on the draft to move, drag its corner (or scroll) to resize.`);
  return y;
}
function addShape(shape) { snap(true); const y = newLayer('shape', { shape, w: shape === 'line' || shape === 'arrow' ? .5 : .35, h: shape === 'line' ? .006 : shape === 'arrow' ? .08 : shape === 'rect' ? .12 : .2, fillOn: true, stroke: 0, radius: shape === 'rect' ? .02 : 0, animIn: 'pop' }); S.layers.push(y); sel = { kind: 'layer', id: y.id }; renderAll(); save(); }
function addCensor(mode, follow = 'none') {
  snap(true);
  const y = newLayer('censor', { mode, follow, w: .3, h: .18, ellipse: follow === 'faces', animIn: 'none', animOut: 'none', amount: mode === 'pixelate' ? .5 : .6, start: follow === 'faces' ? 0 : T, end: follow === 'faces' ? Math.max(layout(), T + 3) : T + 3 });
  S.layers.push(y); sel = { kind: 'layer', id: y.id }; renderAll(); save();
  if (follow === 'faces') { loadFaces(); status('Blurring every face it finds, for the whole video. Trim the bar on the timeline to limit it.'); }
}
function addSticker(emo) { const L = addText('Sticker', { text: emo }); return L; }
TEXT_PRESETS['Sticker'] = { font: 'Inter', weight: 400, size: 220, color: '#ffffff', stroke: 0, shadow: 14, y: .4, anim: 'pop', bg: 'none' };

/* ---------------- per-layer video elements (each overlay plays independently) ---------------- */
const layerEls = {};
function layerEl(y) {
  const a = assets[y.asset]; if (!a || !a.url || a.type === 'image') return null;
  let n = layerEls[y.id]; if (n && n.url === a.url) return n;
  const el = document.createElement('video'); el.src = a.url; el.preload = 'auto'; el.playsInline = true; el.muted = false;
  el.addEventListener('seeked', () => { if (!playing) draw(); });
  el.addEventListener('loadeddata', () => { if (!playing) draw(); });
  return layerEls[y.id] = { el, url: a.url };
}
function layerAudio(n) {
  if (n.gain || !audioCtx) return;
  const src = audioCtx.createMediaElementSource(n.el); n.gain = audioCtx.createGain();
  if (HOOKS.audioChain) { n.chain = HOOKS.audioChain(); src.connect(n.chain.input); n.chain.output.connect(n.gain); } else src.connect(n.gain);
  n.gain.connect(audioCtx.destination); n.gain.connect(recDest);
}
function syncLayers() {
  const live = new Set();
  for (const y of S.layers) {
    if (y.type !== 'media') continue; const n = layerEl(y); if (!n) continue; live.add(y.id);
    const local = T - y.start, inside = local >= 0 && local < y.end - y.start;
    const a = assets[y.asset], want = (y.in || 0) + local * (y.speed || 1);
    if (!playing || !inside || want > (a.duration || 1e9)) { if (!n.el.paused) n.el.pause(); continue; }
    ensureAudio(); layerAudio(n);
    if (n.el.paused || Math.abs(n.el.currentTime - want) > .25) n.el.currentTime = want;
    n.el.playbackRate = y.speed || 1;
    if (n.gain) n.gain.gain.value = (y.mute || (S.tracks.layer && S.tracks.layer.hide)) ? 0 : (y.volume ?? 1);
    if (n.chain) n.chain.set(y);
    if (n.el.paused) n.el.play().catch(() => {});
  }
  for (const id in layerEls) if (!live.has(id) && !layerEls[id].el.paused) layerEls[id].el.pause();
}
HOOKS.tick.push(syncLayers);
HOOKS.stop.push(syncLayers);

/* ---------------- drawing helpers ---------------- */
const lc = document.createElement('canvas'), lx = lc.getContext('2d', { willReadFrequently: true });
const mk = document.createElement('canvas'), mx = mk.getContext('2d');
const tmpC = document.createElement('canvas'), tx = tmpC.getContext('2d');
function shapePath(ctx, shape, w, h, r) {
  ctx.beginPath();
  if (shape === 'circle') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (shape === 'rounded' || shape === 'rect') ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) / 2 * clamp(r || 0, 0, 1) * (shape === 'rounded' ? 2 : 2));
  else if (shape === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? .42 : 1; ctx.lineTo(Math.cos(a) * w / 2 * rr, Math.sin(a) * h / 2 * rr); } ctx.closePath(); }
  else if (shape === 'heart') { const s = Math.min(w, h) / 2; ctx.moveTo(0, h * .35); ctx.bezierCurveTo(-w * .55, -h * .05, -w * .3, -h * .55, 0, -h * .22); ctx.bezierCurveTo(w * .3, -h * .55, w * .55, -h * .05, 0, h * .35); ctx.closePath(); }
  else if (shape === 'arrow') { const hw = Math.min(h * 1.1, w * .35); ctx.moveTo(-w / 2, -h * .18); ctx.lineTo(w / 2 - hw, -h * .18); ctx.lineTo(w / 2 - hw, -h / 2); ctx.lineTo(w / 2, 0); ctx.lineTo(w / 2 - hw, h / 2); ctx.lineTo(w / 2 - hw, h * .18); ctx.lineTo(-w / 2, h * .18); ctx.closePath(); }
  else if (shape === 'line') ctx.rect(-w / 2, -h / 2, w, h);
  else ctx.rect(-w / 2, -h / 2, w, h);
}
function animState(y, local, dur) {
  let a = 1, sc = 1, dx = 0, dy = 0, rot = 0; const d = .35;
  if (!(playing || exporting)) return { a, sc, dx, dy, rot };
  const pin = clamp(local / d, 0, 1), pout = clamp((dur - local) / d, 0, 1);
  const ap = (an, p) => {
    if (an === 'fade') a *= p;
    if (an === 'pop') { sc *= p < 1 ? .5 + .5 * (1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2) : 1; a *= Math.min(1, p * 3); }
    if (an === 'zoom') { sc *= .3 + .7 * easeOut(p); a *= p; }
    if (an === 'spin') { rot += (1 - easeOut(p)) * 180; sc *= easeOut(p); }
    if (an === 'slideL') dx -= (1 - easeOut(p)) * W; if (an === 'slideR') dx += (1 - easeOut(p)) * W;
    if (an === 'slideU') dy += (1 - easeOut(p)) * H; if (an === 'slideD') dy -= (1 - easeOut(p)) * H;
  };
  if (pin < 1) ap(y.animIn, pin); if (pout < 1) ap(y.animOut, pout);
  return { a, sc, dx, dy, rot };
}
// green screen: soft key in Cb/Cr space + spill suppression
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function chromaKey(ctx, w, h, y) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  const [kr, kg, kb] = hexRgb(y.keyColor || '#00ff00');
  const kcb = -.1687 * kr - .3313 * kg + .5 * kb, kcr = .5 * kr - .4187 * kg - .0813 * kb;
  const lo = (y.keySim ?? .3) * 180, hi = lo + Math.max(1, (y.keySmooth ?? .08) * 180);
  const dom = kg >= kr && kg >= kb ? 1 : kb >= kr ? 2 : 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const cb = -.1687 * r - .3313 * g + .5 * b, cr = .5 * r - .4187 * g - .0813 * b;
    const dist = Math.hypot(cb - kcb, cr - kcr);
    const al = dist <= lo ? 0 : dist >= hi ? 1 : (dist - lo) / (hi - lo);
    d[i + 3] = d[i + 3] * al;
    if (y.keySpill !== false && al < 1) { const o = [r, g, b], m = Math.max(o[(dom + 1) % 3], o[(dom + 2) % 3]); if (o[dom] > m) d[i + dom] = m + (o[dom] - m) * al; }
  }
  ctx.putImageData(img, 0, 0);
}
// AI background removal for a layer (person segmentation)
const layerMasks = {};
function cutoutMask(y, srcCanvas) {
  if (segState !== 'ready') { loadSegmenter(); return null; }
  const sw = 256, sh = Math.max(16, Math.round(sw * srcCanvas.height / srcCanvas.width));
  let m = layerMasks[y.id]; if (!m) m = layerMasks[y.id] = { inp: document.createElement('canvas'), out: document.createElement('canvas') };
  m.inp.width = m.out.width = sw; m.inp.height = m.out.height = sh;
  m.inp.getContext('2d').drawImage(srcCanvas, 0, 0, sw, sh);
  segTs = Math.max(segTs + 1, Math.round(performance.now())); let ok = false;
  try {
    segmenter.segmentForVideo(m.inp, segTs, res => {
      const ms = res.confidenceMasks; if (!ms || !ms.length) return;
      const a = ms[0].getAsFloat32Array(), inv = ms.length > 1, ox = m.out.getContext('2d'), img = ox.createImageData(sw, sh);
      for (let i = 0; i < a.length; i++) img.data[i * 4 + 3] = clamp(((inv ? 1 - a[i] : a[i]) - .35) / .3, 0, 1) * 255;
      ox.putImageData(img, 0, 0); ok = true;
    });
  } catch (e) { console.warn(e); }
  return ok ? m.out : null;
}

/* ---------------- face tracking for blur boxes ---------------- */
let faceDet = null, faceState = 'idle', faceTs = 0, lastFaces = [];
async function loadFaces() {
  if (faceState !== 'idle') return; faceState = 'loading'; status('Loading face detection (first time needs internet)…');
  try {
    const v = '0.10.14';
    const mp = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/vision_bundle.mjs`);
    const files = await mp.FilesetResolver.forVisionTasks(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/wasm`);
    faceDet = await mp.FaceDetector.createFromOptions(files, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite', delegate: 'GPU' }, runningMode: 'VIDEO', minDetectionConfidence: .35 });
    faceState = 'ready'; status('Face detection ready — faces are blurred automatically.'); draw();
  } catch (e) { console.error(e); faceState = 'error'; status('Could not load face detection: ' + e.message); }
}
const detC = document.createElement('canvas'), detX = detC.getContext('2d');
let faceFrame = -1;
function detectFaces() {
  if (faceState !== 'ready') { loadFaces(); return lastFaces; }
  const fr = Math.round(T * 30); if (fr === faceFrame && !playing) return lastFaces; faceFrame = fr;
  const s = 384 / Math.max(W, H); detC.width = Math.round(W * s); detC.height = Math.round(H * s);
  detX.drawImage(draft, 0, 0, detC.width, detC.height);
  faceTs = Math.max(faceTs + 1, Math.round(performance.now()));
  try {
    const r = faceDet.detectForVideo(detC, faceTs);
    const found = (r.detections || []).map(dd => { const b = dd.boundingBox; return { x: (b.originX + b.width / 2) / s, y: (b.originY + b.height / 2) / s, w: b.width / s, h: b.height / s }; });
    // smooth against the previous frame so the box doesn't jitter
    lastFaces = found.map(f => { const p = lastFaces.find(q => Math.hypot(q.x - f.x, q.y - f.y) < f.w); return p ? { x: p.x + (f.x - p.x) * .6, y: p.y + (f.y - p.y) * .6, w: p.w + (f.w - p.w) * .5, h: p.h + (f.h - p.h) * .5 } : f; });
  } catch (e) { console.warn(e); }
  return lastFaces;
}
function censorRect(ctx, y, cx, cy, w, h) {
  const x0 = Math.max(0, Math.floor(cx - w / 2)), y0 = Math.max(0, Math.floor(cy - h / 2)), x1 = Math.min(W, Math.ceil(cx + w / 2)), y1 = Math.min(H, Math.ceil(cy + h / 2));
  const rw = x1 - x0, rh = y1 - y0; if (rw < 2 || rh < 2) return;
  ctx.save(); ctx.beginPath();
  if (y.ellipse) ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2); else ctx.rect(cx - w / 2, cy - h / 2, w, h);
  ctx.clip();
  if (y.mode === 'black') { ctx.fillStyle = '#000'; ctx.fillRect(x0, y0, rw, rh); }
  else if (y.mode === 'pixelate') {
    const cell = Math.max(2, W * (.008 + (y.amount ?? .5) * .05)), sx = Math.max(1, Math.round(rw / cell)), sy = Math.max(1, Math.round(rh / cell));
    tmpC.width = sx; tmpC.height = sy; tx.imageSmoothingEnabled = true; tx.drawImage(ctx.canvas, x0, y0, rw, rh, 0, 0, sx, sy);
    ctx.imageSmoothingEnabled = false; ctx.drawImage(tmpC, 0, 0, sx, sy, x0, y0, rw, rh); ctx.imageSmoothingEnabled = true;
  } else {
    const pad = 30; tmpC.width = rw + pad * 2; tmpC.height = rh + pad * 2;
    tx.drawImage(ctx.canvas, x0 - pad, y0 - pad, rw + pad * 2, rh + pad * 2, 0, 0, rw + pad * 2, rh + pad * 2);
    ctx.filter = `blur(${(4 + (y.amount ?? .6) * 30) * W / 1080}px)`; ctx.drawImage(tmpC, x0 - pad, y0 - pad); ctx.filter = 'none';
  }
  ctx.restore();
}

/* ---------------- render all layers ---------------- */
function drawLayers(ctx) {
  for (const y0 of S.layers) {
    const local = T - y0.start, dur = y0.end - y0.start; if (local < 0 || local >= dur) continue;
    if (!!y0.behind !== (layerPass === 'behind')) continue;
    const y = kfEval({ ...LAYER_DEF, ...y0 }, local), an = animState(y, local, dur);
    const cx = y.x * W + an.dx, cy = y.y * H + an.dy;
    if (y.type === 'censor') {
      if (y.follow === 'faces') { for (const f of detectFaces()) censorRect(ctx, y, f.x, f.y, f.w * 1.35, f.h * 1.6); textBoxes[y0.id] = { x: 0, y: 0, w: 0, h: 0 }; continue; }
      const w = y.w * W, h = y.h * H; censorRect(ctx, y, cx, cy, w, h);
      textBoxes[y0.id] = { x: cx - w / 2, y: cy - h / 2, w, h };
      if (!exporting && !playing && sel && sel.id === y0.id) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.setLineDash([4, 4]); ctx.strokeRect(cx - w / 2, cy - h / 2, w, h); ctx.restore(); }
      continue;
    }
    ctx.save();
    ctx.globalAlpha = clamp((y.opacity ?? 1) * an.a, 0, 1);
    ctx.globalCompositeOperation = y.blend || 'source-over';
    if (y.type === 'shape') {
      const w = y.w * W, h = y.h * H;
      ctx.translate(cx, cy); ctx.rotate(((y.rot || 0) + an.rot) * Math.PI / 180); ctx.scale(an.sc, an.sc);
      if (y.shadow) { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = y.shadow * W / 1080; ctx.shadowOffsetY = y.shadow * W / 1080 * .3; }
      shapePath(ctx, y.shape, w, h, y.radius);
      if (y.fillOn !== false) { ctx.fillStyle = y.fill; ctx.fill(); }
      if (y.stroke) { ctx.shadowColor = 'transparent'; ctx.lineWidth = y.stroke * W / 1080; ctx.strokeStyle = y.strokeColor; ctx.lineJoin = 'round'; ctx.stroke(); }
      ctx.restore();
      textBoxes[y0.id] = { x: cx - w / 2, y: cy - h / 2, w, h };
      continue;
    }
    // media layer
    const a = assets[y.asset]; let src = null, sw = 0, sh = 0;
    if (a && a.type === 'image' && a.el) { src = a.el; sw = a.w; sh = a.h; }
    else if (a && typeof xRun !== 'undefined' && xRun && xLay.has(y0.id)) { src = xLay.get(y0.id); sw = src.width; sh = src.height; }
    else if (a) { const n = layerEl(y); if (n && n.el.readyState >= 2) { src = n.el; sw = n.el.videoWidth; sh = n.el.videoHeight; if (!playing) { const want = (y.in || 0) + local * (y.speed || 1); if (Math.abs(n.el.currentTime - want) > .04 && !n.el.seeking) n.el.currentTime = want; } } }
    if (!src || !sw) { ctx.restore(); continue; }
    const dw = Math.max(2, Math.round(y.scale * W)), dh = Math.max(2, Math.round(dw * sh / sw));
    lc.width = dw; lc.height = dh; lx.clearRect(0, 0, dw, dh);
    const look = LOOKS[y.look || 'none']; let f = look && look.filter !== 'none' ? look.filter : '';
    if (y.blurAmt) f += ` blur(${y.blurAmt * W / 1080}px)`;
    lx.filter = f.trim() || 'none';
    lx.save(); if (y.flipX) { lx.translate(dw, 0); lx.scale(-1, 1); } lx.drawImage(src, 0, 0, dw, dh); lx.restore(); lx.filter = 'none';
    if (look && look.tint) { lx.globalCompositeOperation = 'source-atop'; lx.globalAlpha = .6; lx.fillStyle = look.tint[0]; lx.fillRect(0, 0, dw, dh); lx.globalAlpha = 1; lx.globalCompositeOperation = 'source-over'; }
    if (y.key) chromaKey(lx, dw, dh, y);
    if (y.cutout) { const m = cutoutMask(y, lc); if (m) { lx.globalCompositeOperation = 'destination-in'; lx.filter = `blur(${1.5 * W / 1080}px)`; lx.drawImage(m, 0, 0, dw, dh); lx.filter = 'none'; lx.globalCompositeOperation = 'source-over'; } }
    if (y.mask && y.mask !== 'none') {
      mk.width = dw; mk.height = dh; mx.clearRect(0, 0, dw, dh); mx.save(); mx.translate(dw / 2, dh / 2);
      const fe = (y.feather || 0) * Math.min(dw, dh) * .25; if (fe) mx.filter = `blur(${fe}px)`;
      mx.fillStyle = '#fff'; shapePath(mx, y.mask, dw - fe * 2.2, dh - fe * 2.2, y.radius); mx.fill(); mx.restore(); mx.filter = 'none';
      lx.globalCompositeOperation = 'destination-in'; lx.drawImage(mk, 0, 0); lx.globalCompositeOperation = 'source-over';
    } else if (y.feather) {
      mk.width = dw; mk.height = dh; const fe = y.feather * Math.min(dw, dh) * .25; mx.filter = `blur(${fe}px)`; mx.fillStyle = '#fff'; mx.fillRect(fe * 1.1, fe * 1.1, dw - fe * 2.2, dh - fe * 2.2); mx.filter = 'none';
      lx.globalCompositeOperation = 'destination-in'; lx.drawImage(mk, 0, 0); lx.globalCompositeOperation = 'source-over';
    }
    ctx.translate(cx, cy); ctx.rotate(((y.rot || 0) + an.rot) * Math.PI / 180); ctx.scale(an.sc, an.sc);
    if (y.shadow) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = y.shadow * W / 1080; ctx.shadowOffsetY = y.shadow * W / 1080 * .35; }
    ctx.drawImage(lc, -dw / 2, -dh / 2);
    ctx.shadowColor = 'transparent';
    if (y.border) { ctx.lineWidth = y.border * W / 1080; ctx.strokeStyle = y.borderColor; shapePath(ctx, y.mask === 'none' ? 'rect' : y.mask, dw - ctx.lineWidth, dh - ctx.lineWidth, y.radius); ctx.stroke(); }
    ctx.restore();
    textBoxes[y0.id] = { x: cx - dw / 2, y: cy - dh / 2, w: dw, h: dh };
  }
}
HOOKS.layers.push(drawLayers);

/* ---------------- progress bar ---------------- */
HOOKS.afterFx.push(ctx => {
  const p = S.fx.progress; if (!p) return; const tot = layout(); if (!tot) return;
  const h = Math.max(2, (S.fx.progressH || 8) * W / 1080), y = S.fx.progressPos === 'top' ? 0 : H - h;
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(0, y, W, h);
  ctx.fillStyle = S.fx.progressColor || '#ffffff'; ctx.fillRect(0, y, W * clamp(T / tot, 0, 1), h);
});

/* ---------------- positions presets ---------------- */
const POS = {
  'Top left': { x: .26, y: .17 }, 'Top right': { x: .74, y: .17 }, 'Bottom left': { x: .26, y: .8 }, 'Bottom right': { x: .74, y: .8 }, 'Centre': { x: .5, y: .5 },
  'Full frame': { x: .5, y: .5, full: true }, 'Split top': { x: .5, y: .25, half: 'top' }, 'Split bottom': { x: .5, y: .75, half: 'bottom' }, 'Split left': { x: .25, y: .5, half: 'left' }, 'Split right': { x: .75, y: .5, half: 'right' },
};
function placeLayer(y, name) {
  const p = POS[name]; const a = assets[y.asset];
  const ar = y.type === 'media' && a ? (layerEls[y.id]?.el.videoHeight ? layerEls[y.id].el.videoWidth / layerEls[y.id].el.videoHeight : a.w / a.h) : y.w * W / (y.h * H);
  if (y.kf) { delete y.kf.x; delete y.kf.y; delete y.kf.scale; }
  y.x = p.x; y.y = p.y;
  if (y.type === 'media') {
    if (p.full) y.scale = Math.max(1, (H / W) * ar), y.mask = 'none', y.shadow = 0, y.border = 0;
    else if (p.half === 'top' || p.half === 'bottom') { y.scale = Math.max(1, (H / 2 / W) * ar); y.mask = 'none'; y.shadow = 0; }
    else if (p.half) { y.scale = .5; y.mask = 'none'; y.shadow = 0; }
    else if (y.scale > .6) y.scale = .42;
  } else if (p.full) { y.w = 1; y.h = 1; }
}

/* ---------------- inspector ---------------- */
function layerInspector() {
  const el = $('#inspector'), y = findSel(); const o = { ...LAYER_DEF, ...y }; Object.keys(LAYER_DEF).forEach(k => { if (y[k] === undefined) y[k] = LAYER_DEF[k]; });
  const a = assets[y.asset]; const idx = S.layers.indexOf(y);
  const sel2 = (k, obj) => `<select data-k="${k}">${Object.entries(obj).map(([v, l]) => `<option value="${v}" ${o[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const chk = (k, label) => `<label class="hint"><input type="checkbox" data-k="${k}" ${o[k] ? 'checked' : ''}> ${label}</label>`;
  let body = '';
  if (y.type === 'media') body = `
    <h3>Position</h3><div class="chips">${Object.keys(POS).map(p => `<span class="chip" data-pos="${p}">${p}</span>`).join('')}</div>
    ${field('Size', rng('scale', .02, 3, .005, o.scale))}
    ${field('X', rng('x', -.5, 1.5, .005, o.x))}${field('Y', rng('y', -.5, 1.5, .005, o.y))}
    ${field('Rotate', rng('rot', -180, 180, 1, o.rot))}${field('Opacity', rng('opacity', 0, 1, .01, o.opacity))}
    ${field('Blend', sel2('blend', BLENDS))}
    <h3>Shape &amp; frame</h3>
    ${field('Mask', sel2('mask', MASKS))}${field('Corners', rng('radius', 0, .5, .01, o.radius))}${field('Feather', rng('feather', 0, 1, .01, o.feather))}
    ${field('Border', rng('border', 0, 40, 1, o.border) + `<input type="color" data-k="borderColor" value="${o.borderColor}">`)}
    ${field('Shadow', rng('shadow', 0, 60, 1, o.shadow))}${field('Flip', chk('flipX', 'mirror'))}
    ${field('Look', sel2('look', Object.fromEntries(Object.entries(LOOKS).map(([k, v]) => [k, v.label]))))}${field('Blur', rng('blurAmt', 0, 30, .5, o.blurAmt))}
    <h3>Green screen</h3>
    ${field('Key out', chk('key', 'remove this colour') + `<input type="color" data-k="keyColor" value="${o.keyColor}"><button class="small" id="pickKey" title="Pick the colour from the screen">pick</button>`)}
    ${field('Tolerance', rng('keySim', 0, 1, .01, o.keySim))}${field('Edge softness', rng('keySmooth', 0, .5, .01, o.keySmooth))}
    ${field('Spill', chk('keySpill', 'remove green fringe'))}
    <h3>Behind the person (AI)</h3>
    ${field('Behind subject', chk('behind', 'put this under the person'))}
    <div class="hint" style="margin-bottom:6px">Tucks this overlay behind the person in your main video, like text behind subject. Needs internet once to download the AI.</div>
    <h3>Background removal (AI)</h3>
    ${field('Cut out person', chk('cutout', 'remove background') + ` <span class="hint">${o.cutout ? (segState === 'ready' ? 'AI on' : segState === 'loading' ? 'loading AI…' : '') : ''}</span>`)}
    <div class="hint" style="margin-bottom:6px">Works on people (selfie / talking-head footage). Needs internet once to download the AI.</div>
    ${a && a.type !== 'image' ? `<h3>Sound</h3>${field('Volume', rng('volume', 0, 2, .05, o.volume))}${field('Mute', chk('mute', 'mute'))}${field('Speed', rng('speed', .25, 4, .05, o.speed))}` : ''}`;
  if (y.type === 'shape') body = `
    ${field('Shape', sel2('shape', SHAPES))}
    ${field('Fill', chk('fillOn', 'fill') + `<input type="color" data-k="fill" value="${o.fill}">`)}
    ${field('Outline', rng('stroke', 0, 40, 1, o.stroke) + `<input type="color" data-k="strokeColor" value="${o.strokeColor}">`)}
    ${field('Width', rng('w', .005, 1.5, .005, o.w))}${field('Height', rng('h', .002, 1.5, .002, o.h))}
    ${field('Corners', rng('radius', 0, 1, .01, o.radius))}
    ${field('X', rng('x', -.5, 1.5, .005, o.x))}${field('Y', rng('y', -.5, 1.5, .005, o.y))}
    ${field('Rotate', rng('rot', -180, 180, 1, o.rot))}${field('Opacity', rng('opacity', 0, 1, .01, o.opacity))}
    ${field('Shadow', rng('shadow', 0, 60, 1, o.shadow))}${field('Blend', sel2('blend', BLENDS))}`;
  if (y.type === 'censor') body = `
    ${field('Effect', sel2('mode', { blur: 'Blur', pixelate: 'Pixelate', black: 'Black box' }))}
    ${field('Strength', rng('amount', 0, 1, .01, o.amount))}
    ${field('Follow', sel2('follow', { none: 'Fixed box (animate with ◆)', faces: 'Every face (automatic)' }))}
    ${o.follow === 'faces' ? `<div class="hint" style="margin-bottom:6px">${faceState === 'ready' ? 'Face detection on.' : faceState === 'loading' ? 'Loading face detection…' : faceState === 'error' ? 'Face detection failed to load.' : ''} Best on clear, front-facing faces.</div>` : `
    ${field('Oval', chk('ellipse', 'oval shape'))}
    ${field('Width', rng('w', .02, 1, .005, o.w))}${field('Height', rng('h', .02, 1, .005, o.h))}
    ${field('X', rng('x', 0, 1, .005, o.x))}${field('Y', rng('y', 0, 1, .005, o.y))}
    <div class="hint" style="margin-bottom:6px">To follow something moving: add ◆ keyframes on X / Y at a few points.</div>`}`;
  el.innerHTML = `<h3>Layer ${idx + 1} of ${S.layers.length} · ${layerLabel(y).replace(/</g, '&lt;')}</h3>
    <div class="row" style="flex-wrap:wrap"><button class="small" id="lyFront" title="Bring to front">⇈ Front</button><button class="small" id="lyUp">↑</button><button class="small" id="lyDown">↓</button><button class="small" id="lyBack" title="Send to back">⇊ Back</button><button class="small" id="lyDup">Duplicate</button></div>
    ${body}
    ${y.type !== 'censor' || y.follow !== 'faces' ? `<h3>Animation</h3>${field('In', sel2('animIn', LAYER_ANIMS))}${field('Out', sel2('animOut', LAYER_ANIMS))}` : ''}
    <h3>Timing</h3>
    ${field('Start (s)', `<input type="number" step=".05" data-k="start" value="${y.start.toFixed(2)}">`)}
    ${field('End (s)', `<input type="number" step=".05" data-k="end" value="${y.end.toFixed(2)}">`)}
    ${y.type === 'media' && a && a.type !== 'image' ? field('Starts from (s)', `<input type="number" step=".05" data-k="in" value="${(+y.in || 0).toFixed(2)}">`) : ''}
    <div class="row"><button class="small" id="lyPh">Start at playhead</button><button class="small" id="lyAll">Whole video</button></div>
    <div class="hint">Drag the layer on the draft to move it · drag its bottom-right corner or scroll to resize · ◆ animates a setting over time.</div>`;
  el.querySelectorAll('[data-pos]').forEach(c => c.onclick = () => { snap(true); placeLayer(y, c.dataset.pos); renderAll(); save(); });
  const move = to => { snap(true); const i = S.layers.indexOf(y); S.layers.splice(i, 1); S.layers.splice(clamp(to, 0, S.layers.length), 0, y); renderAll(); save(); };
  $('#lyFront').onclick = () => move(S.layers.length); $('#lyBack').onclick = () => move(0);
  $('#lyUp').onclick = () => move(idx + 1); $('#lyDown').onclick = () => move(idx - 1);
  $('#lyDup').onclick = () => { snap(true); const n = { ...JSON.parse(JSON.stringify(y)), id: uid(), x: Math.min(1, y.x + .05), y: Math.min(1, y.y + .05) }; S.layers.splice(idx + 1, 0, n); sel = { kind: 'layer', id: n.id }; renderAll(); save(); };
  $('#lyPh').onclick = () => { snap(true); const d = y.end - y.start; y.start = T; y.end = T + d; renderAll(); save(); };
  $('#lyAll').onclick = () => { snap(true); y.start = 0; y.end = Math.max(layout(), .5); renderAll(); save(); };
  const pk = $('#pickKey'); if (pk) pk.onclick = async () => {
    if (window.EyeDropper) { try { const r = await new EyeDropper().open(); snap(true); y.keyColor = r.sRGBHex; y.key = true; renderInspector(); draw(); save(); } catch (e) { } }
    else status('Your browser has no colour picker — use the colour box instead (Chrome / Edge have the picker).');
  };
  if (y.cutout || y.behind) loadSegmenter();
  if (y.follow === 'faces') loadFaces();
}
const _riLayers = renderInspector;
renderInspector = function () {
  if (sel && sel.kind === 'layer' && findSel()) {
    // reuse the generic slider wiring by rendering through the normal path with our HTML
    layerInspector(); wireGeneric($('#inspector')); decorateKf($('#inspector')); return;
  }
  _riLayers();
  if (findSel()) return;
  const el = $('#inspector'), anchor = [...el.querySelectorAll('h3')].find(h => h.textContent.startsWith('Add text'));
  if (anchor) { anchor.insertAdjacentHTML('beforebegin', layersPanel()); wireLayersPanel(el); }
};
// same behaviour as the inspector's own data-k wiring (kept here so layers don't depend on internals)
function wireGeneric(el) {
  el.querySelectorAll('[data-k]').forEach(inp => {
    const k = inp.dataset.k;
    const h = () => {
      snap();
      let v = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' || inp.type === 'number' ? +inp.value : inp.value;
      const tgt = findSel(); if (!tgt) return;
      if (!kfSet(tgt, sel.kind, k, v)) tgt[k] = v;
      for (const m of multi) { const o2 = listOf(m.kind).find(x => x.id === m.id); if (o2 && m.kind === sel.kind && !['start', 'end', 'in'].includes(k)) o2[k] = v; }
      const sv = el.querySelector(`[data-v="${k}"]`); if (sv) sv.textContent = (+v).toFixed(+inp.step < 1 ? 2 : 0);
      if (k === 'behind' && v) loadSegmenter();
      if (['start', 'end', 'in', 'shape', 'mode', 'follow', 'key', 'cutout', 'mask', 'behind'].includes(k)) { renderTimeline(); if (['follow', 'cutout', 'key'].includes(k)) renderInspector(); } else draw();
      save();
    };
    inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'checkbox' || inp.type === 'color' ? 'change' : 'input', h);
    if (inp.type === 'color') inp.addEventListener('input', h);
  });
}

/* ---------------- "Layers" panel (nothing selected) ---------------- */
function layersPanel() {
  const media = Object.values(assets).filter(a => !a.missing && (a.type === 'video' || a.type === 'image'));
  return `<h3 id="layersHead">Layers <span class="hint">(overlays on top of the video)</span></h3>
    <div class="row" style="flex-wrap:wrap"><button class="small acc" id="lyAddFile">+ Video / image overlay</button><input type="file" id="lyFile" accept="video/*,image/*" multiple class="fileIn"></div>
    ${media.length ? `<div class="hint" style="margin-bottom:4px">or use a clip you already imported:</div><div class="chips">${media.map(a => `<span class="chip" data-lyasset="${a.id}">⧉ ${a.name.replace(/</g, '&lt;')}</span>`).join('')}</div>` : ''}
    <div class="hint" style="margin:4px 0">Shapes</div><div class="chips">${Object.entries(SHAPES).map(([k, v]) => `<span class="chip" data-lyshape="${k}">${v}</span>`).join('')}</div>
    <div class="hint" style="margin:4px 0">Hide things</div><div class="chips"><span class="chip" data-lycensor="blur">Blur box</span><span class="chip" data-lycensor="pixelate">Pixelate box</span><span class="chip" data-lycensor="black">Black box</span><span class="chip" data-lyfaces>Blur all faces (auto)</span></div>
    <div class="hint" style="margin:4px 0">Stickers</div><div class="chips sticks">${STICKERS.map(s => `<span class="chip" data-sticker="${s}">${s}</span>`).join('')}</div>
    ${field('Progress bar', `<input type="checkbox" id="pbOn" ${S.fx.progress ? 'checked' : ''}> <select id="pbPos" style="width:auto"><option value="bottom">bottom</option><option value="top" ${S.fx.progressPos === 'top' ? 'selected' : ''}>top</option></select> <input type="color" id="pbCol" value="${S.fx.progressColor || '#ffffff'}">`)}
    <div class="hint" style="margin-bottom:10px">Each layer gets its own lane above VIDEO (top lane = in front). Select one to move, resize, mask, key out green, remove its background or animate it.</div>`;
}
let pendingLayerAt = 0;
function wireLayersPanel(el) {
  $('#lyAddFile').onclick = () => { pendingLayerAt = T; $('#lyFile').click(); };
  $('#lyFile').onchange = e => { addFiles([...e.target.files], { asLayer: true, start: pendingLayerAt }); e.target.value = ''; };
  el.querySelectorAll('[data-lyasset]').forEach(c => c.onclick = () => { snap(true); addMediaLayer(assets[c.dataset.lyasset], T); });
  el.querySelectorAll('[data-lyshape]').forEach(c => c.onclick = () => addShape(c.dataset.lyshape));
  el.querySelectorAll('[data-lycensor]').forEach(c => c.onclick = () => addCensor(c.dataset.lycensor));
  el.querySelector('[data-lyfaces]').onclick = () => addCensor('blur', 'faces');
  el.querySelectorAll('[data-sticker]').forEach(c => c.onclick = () => addSticker(c.dataset.sticker));
  $('#pbOn').onchange = e => { snap(true); S.fx.progress = e.target.checked; draw(); save(); };
  $('#pbPos').onchange = e => { S.fx.progressPos = e.target.value; draw(); save(); };
  $('#pbCol').oninput = e => { S.fx.progressColor = e.target.value; draw(); save(); };
}
$('#bLayer').onclick = () => {
  stop(); sel = null; multi = []; renderAll();
  if (typeof setTab === 'function' && matchMedia('(max-width:820px)').matches) setTab('inspector');
  const h = $('#layersHead'); if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

/* ---------------- bin: "use as layer" buttons ---------------- */
const _renderBin = renderBin;
renderBin = function () {
  _renderBin();
  const items = [...document.querySelectorAll('#bin .asset')], list = Object.values(assets);
  items.forEach((d, i) => {
    const a = list[i]; if (!a || a.missing || a.type === 'audio') return;
    const b = document.createElement('button'); b.className = 'small'; b.textContent = '⧉'; b.title = 'Add as a layer (overlay / picture-in-picture)'; b.style.marginLeft = 'auto';
    b.onclick = e => { e.stopPropagation(); snap(true); addMediaLayer(a, T); };
    d.appendChild(b);
  });
};

/* ---------------- commands ---------------- */
CMDS.unshift(
  [/^(add )?(an? )?(overlay|pip|picture in picture|layer|logo|watermark)$/, () => { $('#bLayer').click(); pendingLayerAt = T; $('#lyFile').click(); return 'Pick a video or image for the layer…'; }],
  [/^(blur|hide|censor) (all |the |every )?faces?$/, () => { addCensor('blur', 'faces'); return 'Blurring all faces automatically.'; }],
  [/^(add )?(a )?(blur|pixelate|black) (box|area|bar)$/, m => { addCensor(m[3] === 'pixelate' ? 'pixelate' : m[3]); return 'Box added — drag it over what you want to hide.'; }],
  [/^(add )?(a )?(rectangle|box shape|circle|arrow|line|star|heart)$/, m => { addShape({ rectangle: 'rect', 'box shape': 'rect' }[m[3]] || m[3]); return `${m[3]} added.`; }],
  [/^(add )?(a )?progress bar$/, () => { S.fx.progress = true; return 'Progress bar on.'; }],
  [/^(no|remove) progress bar$/, () => { S.fx.progress = false; return 'Progress bar off.'; }],
  [/^(add )?(a )?sticker\s*(.*)$/, m => { const e = m[3] && [...m[3]].find(ch => /\p{Extended_Pictographic}/u.test(ch)) ? m[3].trim() : STICKERS[Math.floor(Math.random() * 8)]; addSticker(e); return `Sticker ${e} added.`; }],
  [/^(layer|overlay|pip) (top left|top right|bottom left|bottom right|cent(?:er|re)|full ?(?:screen|frame)?|split top|split bottom|split left|split right)$/, m => {
    const y = layerTarget(); if (!y) return 'Select a layer first.';
    const k = Object.keys(POS).find(p => p.toLowerCase().replace('centre', 'center') === m[2].replace('centre', 'center').replace(/^full.*/, 'full frame')) || 'Centre'; placeLayer(y, k); return `Layer: ${k}.`;
  }],
  [/^(layer|overlay|pip) (bigger|larger|smaller)$/, m => { const y = layerTarget(); if (!y) return 'Select a layer first.'; const f = m[2] === 'smaller' ? .85 : 1.18; if (y.type === 'media') y.scale *= f; else { y.w *= f; y.h *= f; } return 'Layer resized.'; }],
  [/^(layer|overlay|pip) (round|rounded|circle|heart|star|square)$/, m => { const y = layerTarget(); if (!y) return 'Select a layer first.'; y.mask = { round: 'rounded', square: 'none' }[m[2]] || m[2]; return 'Layer mask changed.'; }],
  [/^(green ?screen|chroma ?key|key out green|remove green)$/, () => { const y = layerTarget('media'); if (!y) return 'Add a video layer first (green screen works on layers).'; y.key = true; y.keyColor = '#00ff00'; return 'Green screen on — fine-tune tolerance in the layer panel.'; }],
  [/^(remove|cut out) (the )?background$/, () => { const y = layerTarget('media'); if (!y) return 'Add a video layer first (background removal works on layers).'; y.cutout = true; loadSegmenter(); return 'Removing the background (AI)…'; }],
  [/^(layer|overlay) (to )?(front|back)$/, m => { const y = layerTarget(); if (!y) return false; S.layers = S.layers.filter(x => x !== y); m[3] === 'front' ? S.layers.push(y) : S.layers.unshift(y); return 'Layer order changed.'; }],
  [/^split ?screen$/, () => { const vids = Object.values(assets).filter(a => !a.missing && a.type === 'video'); if (vids.length < 2) return 'Import two videos first.'; const y = addMediaLayer(vids[1], 0); placeLayer(y, S.aspect === '9:16' ? 'Split bottom' : 'Split right'); y.end = Math.max(layout(), 1); return 'Split screen: second video is a layer on the other half.'; }],
);
function layerTarget(type) {
  if (sel && sel.kind === 'layer') { const y = findSel(); if (y && (!type || y.type === type)) return y; }
  const vis = S.layers.filter(y => T >= y.start && T < y.end && (!type || y.type === type));
  return vis[vis.length - 1] || S.layers.filter(y => !type || y.type === type).slice(-1)[0];
}
