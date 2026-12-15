/* ClipDraft — browser video editor with live raw-vs-draft preview,
   text-behind-subject (AI person cutout), looks, silence cutting, notes, export. */
'use strict';
const $ = s => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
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
const TRANSITIONS = { cut: 'Cut', flash: 'Flash', fade: 'Fade from black', zoom: 'Zoom punch', whip: 'Whip blur' };
const ANIMS = { none: 'None', fade: 'Fade', pop: 'Pop', slide: 'Slide up', type: 'Typewriter', words: 'Word by word', karaoke: 'Karaoke highlight' };
const CAP_STYLE_KEYS = ['font', 'size', 'weight', 'color', 'hl', 'stroke', 'strokeColor', 'shadow', 'italic', 'bg', 'boxColor', 'x', 'y', 'anim', 'spacing', 'opacity', 'behind', 'blur', 'glow', 'wrap', 'align'];
const CAP_DEFAULT = { preset: 'Word pop', maxWords: 3, upper: false, model: 'onnx-community/whisper-base_timestamped', lang: 'auto' };
const FONTS = ['Inter', 'Anton', 'Bebas Neue', 'Playfair Display', 'Instrument Serif', 'JetBrains Mono', 'VT323'];
const ASPECTS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080], '4:5': [1080, 1350] };

/* ---------------- state ---------------- */
let S = { aspect: '9:16', clips: [], texts: [], notes: [], fx: { grain: 0, vignette: 0, letterbox: 0 }, cap: null, capSrc: {} };
const assets = {};            // id -> {id,name,size,type,url,el,duration,w,h,thumb}
let sel = null;               // {kind:'clip'|'text', id}
let T = 0, playing = false, activeClip = null;
const undoStack = [], redoStack = [];
let lastSnap = 0;

function snap(force) {
  const now = performance.now();
  if (!force && now - lastSnap < 700) return;
  lastSnap = now;
  undoStack.push(JSON.stringify(S)); if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
}
function undo() { if (!undoStack.length) return; redoStack.push(JSON.stringify(S)); S = JSON.parse(undoStack.pop()); afterLoad(); }
function redo() { if (!redoStack.length) return; undoStack.push(JSON.stringify(S)); S = JSON.parse(redoStack.pop()); afterLoad(); }
function afterLoad() { if (sel && !findSel()) sel = null; $('#aspect').value = S.aspect; resize(); renderAll(); }
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const meta = Object.values(assets).map(a => ({ id: a.id, name: a.name, size: a.size, type: a.type, duration: a.duration }));
    localStorage.setItem('clipdraft.project', JSON.stringify({ S, meta }));
  }, 300);
}

/* ---------------- timeline math ---------------- */
const clipLen = c => (c.out - c.in) / (c.speed || 1);
function layout() { let t = 0; for (const c of S.clips) { c._s = t; t += clipLen(c); c._e = t; } return t; }
function total() { return Math.max(layout(), ...S.texts.map(x => x.end), 0); }
function clipAt(t) { layout(); return S.clips.find(c => t >= c._s && t < c._e) || (t >= total() - 1e-3 ? S.clips[S.clips.length - 1] : null); }
function findSel() { if (!sel) return null; return (sel.kind === 'clip' ? S.clips : S.texts).find(x => x.id === sel.id); }

/* ---------------- canvases ---------------- */
const draft = $('#draft'), raw = $('#raw');
const dctx = draft.getContext('2d'), rctx = raw.getContext('2d');
const frameC = document.createElement('canvas'), fctx = frameC.getContext('2d');
const personC = document.createElement('canvas'), pctx = personC.getContext('2d');
const segC = document.createElement('canvas'), sctx = segC.getContext('2d', { willReadFrequently: true });
const maskC = document.createElement('canvas'), mctx = maskC.getContext('2d');
let W = 540, H = 960, quality = .5, exporting = false;
function resize() {
  const [w, h] = ASPECTS[S.aspect]; const q = exporting ? 1 : quality;
  W = Math.round(w * q); H = Math.round(h * q);
  for (const c of [draft, frameC, personC]) { c.width = W; c.height = H; }
  raw.width = Math.round(W * .6); raw.height = Math.round(H * .6);
  const sw = 256; segC.width = sw; segC.height = Math.round(sw * H / W); maskC.width = segC.width; maskC.height = segC.height;
  draw();
}

/* ---------------- AI subject cutout (MediaPipe) ---------------- */
let segmenter = null, segState = 'idle', maskReady = false;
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
function coverDraw(ctx, src, sw, sh, w, h, c, progress) {
  let z = (c.zoom || 1);
  if (c.kenburns) z *= 1 + .1 * progress;
  if (c.transition === 'zoom' && c._local < .35) z *= 1 + .25 * (1 - c._local / .35) ** 2;
  const s = Math.max(w / sw, h / sh) * z;
  const dw = sw * s, dh = sh * s;
  const dx = (w - dw) / 2 + (c.panX || 0) * (dw - w) / 2, dy = (h - dh) / 2 + (c.panY || 0) * (dh - h) / 2;
  ctx.drawImage(src, dx, dy, dw, dh);
}
function drawFrame(t) {
  const c = clipAt(t);
  fctx.save(); fctx.fillStyle = '#000'; fctx.fillRect(0, 0, W, H);
  if (c) {
    const a = assets[c.asset];
    if (a && a.el && (a.type === 'image' || a.el.readyState >= 2)) {
      const sw = a.w, sh = a.h; c._local = t - c._s;
      const look = LOOKS[c.look || 'none'];
      let f = look.filter !== 'none' ? look.filter : '';
      if (c.transition === 'whip' && c._local < .25) f += ` blur(${(1 - c._local / .25) * 14 * W / 1080}px)`;
      if (c.bright) f += ` brightness(${1 + c.bright})`;
      fctx.filter = f.trim() || 'none';
      coverDraw(fctx, a.el, sw, sh, W, H, c, clipLen(c) ? c._local / clipLen(c) : 0);
      fctx.filter = 'none';
      if (look.tint) { fctx.globalCompositeOperation = look.tint[1]; fctx.fillStyle = look.tint[0]; fctx.fillRect(0, 0, W, H); fctx.globalCompositeOperation = 'source-over'; }
      if (look.vhs) {
        fctx.globalAlpha = .18; fctx.fillStyle = '#000';
        for (let y = 0; y < H; y += Math.max(2, H / 360)) fctx.fillRect(0, y, W, Math.max(1, H / 900));
        fctx.globalAlpha = .08; fctx.drawImage(grainTiles[(Math.random() * 4) | 0], 0, 0, W, H); fctx.globalAlpha = 1;
      }
      // transitions (incoming)
      if (c.transition === 'flash' && c._local < .3) { fctx.fillStyle = `rgba(255,255,255,${1 - c._local / .3})`; fctx.fillRect(0, 0, W, H); }
      if (c.transition === 'fade' && c._local < .5) { fctx.fillStyle = `rgba(0,0,0,${1 - c._local / .5})`; fctx.fillRect(0, 0, W, H); }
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
  const vis = S.texts.filter(x => T >= x.start && T <= x.end);
  const behind = vis.filter(x => x.behind), front = vis.filter(x => !x.behind);
  dctx.clearRect(0, 0, W, H);
  dctx.drawImage(frameC, 0, 0);
  for (const k in textBoxes) delete textBoxes[k];
  if (behind.length) {
    behind.forEach(L => drawText(dctx, L, T));
    runSegmentation();
    if (maskReady) {
      pctx.clearRect(0, 0, W, H); pctx.globalCompositeOperation = 'source-over'; pctx.drawImage(frameC, 0, 0);
      pctx.globalCompositeOperation = 'destination-in'; pctx.filter = `blur(${2 * W / 1080}px)`; pctx.drawImage(maskC, 0, 0, W, H);
      pctx.filter = 'none'; pctx.globalCompositeOperation = 'source-over';
      dctx.drawImage(personC, 0, 0);
    }
  }
  front.forEach(L => drawText(dctx, L, T));
  drawFx(dctx);
  // selection outline
  if (!exporting && sel && sel.kind === 'text' && textBoxes[sel.id]) { const b = textBoxes[sel.id]; dctx.strokeStyle = '#4da3ff'; dctx.lineWidth = 2; dctx.setLineDash([6, 4]); dctx.strokeRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12); dctx.setLineDash([]); }
  // raw
  rctx.fillStyle = '#000'; rctx.fillRect(0, 0, raw.width, raw.height);
  if (c && $('#showRaw').checked) {
    const a = assets[c.asset];
    if (a && a.el && (a.type === 'image' || a.el.readyState >= 2)) {
      const s = Math.min(raw.width / a.w, raw.height / a.h); const dw = a.w * s, dh = a.h * s;
      rctx.drawImage(a.el, (raw.width - dw) / 2, (raw.height - dh) / 2, dw, dh);
    }
  }
  $('#tc').textContent = fmt(T) + ' / ' + fmt(total());
  const ph = $('#playhead'); ph.style.left = (T * pps) + 'px';
}

/* ---------------- playback ---------------- */
let audioCtx = null, recDest = null;
function ensureAudio(a) {
  if (!audioCtx) { audioCtx = new AudioContext(); recDest = audioCtx.createMediaStreamDestination(); }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  if (a && a.type !== 'image' && !a.node) {
    a.node = audioCtx.createMediaElementSource(a.el); a.gain = audioCtx.createGain();
    a.node.connect(a.gain); a.gain.connect(audioCtx.destination); a.gain.connect(recDest);
  }
}
function syncMedia(seekOnly) {
  const c = clipAt(T); if (!c) return;
  const a = assets[c.asset]; if (!a || !a.el) return;
  for (const o of Object.values(assets)) if (o !== a && o.el && o.type !== 'image' && !o.el.paused) o.el.pause();
  if (a.type === 'image') return;
  const want = c.in + (T - c._s) * (c.speed || 1);
  if (Math.abs(a.el.currentTime - want) > (playing ? .3 : .02) || activeClip !== c.id) a.el.currentTime = want;
  a.el.playbackRate = c.speed || 1;
  if (a.gain) a.gain.gain.value = c.mute ? 0 : (c.volume ?? 1);
  activeClip = c.id;
  if (!seekOnly && playing && a.el.paused) a.el.play().catch(() => {});
}
let lastTick = 0;
function tick(now) {
  if (playing) {
    const c = clipAt(T); const a = c && assets[c.asset];
    const dt = lastTick ? (now - lastTick) / 1000 : 0;
    if (!c) { stop(); }
    else if (a.type === 'image') { T += dt; }
    else if (activeClip === c.id && !a.el.seeking && !a.el.paused) { T = c._s + (a.el.currentTime - c.in) / (c.speed || 1); }
    else if (activeClip !== c.id) syncMedia();
    if (c && (T >= c._e - .01 || (a.el && a.el.ended) || (a.type !== 'image' && a.el.currentTime >= c.out - .02 && activeClip === c.id))) {
      T = c._e + 1e-4;
      if (a.el && a.type !== 'image') a.el.pause();
      if (T >= layout() - 1e-3) { if (S.texts.some(x => x.end > T)) { /* trailing text over black */ } stop(); if (exporting) finishExport(); }
      else syncMedia();
    }
    autoscroll();
  }
  lastTick = now;
  draw();
  requestAnimationFrame(tick);
}
function play() {
  if (!S.clips.length) return;
  if (T >= layout() - .05) T = 0;
  playing = true; const c = clipAt(T); ensureAudio(c && assets[c.asset]);
  Object.values(assets).forEach(a => ensureAudio(a));
  activeClip = null; syncMedia();
  $('#bPlay').textContent = '❚❚ Pause';
}
function stop() { playing = false; Object.values(assets).forEach(a => a.el && a.type !== 'image' && a.el.pause()); $('#bPlay').textContent = '▶ Play'; }
function seek(t) { T = clamp(t, 0, total()); activeClip = null; syncMedia(true); renderInspectorTimes(); }
function autoscroll() { const sc = $('#tlscroll'); const x = T * pps; if (x > sc.scrollLeft + sc.clientWidth - 60 || x < sc.scrollLeft) sc.scrollLeft = x - 60; }

/* ---------------- import ---------------- */
function addFiles(files) {
  for (const f of files) {
    const type = f.type.startsWith('image') ? 'image' : f.type.startsWith('audio') ? 'audio' : 'video';
    // relink missing asset with same name+size
    let a = Object.values(assets).find(x => x.missing && x.name === f.name && x.size === f.size);
    if (!a) { a = { id: uid(), name: f.name, size: f.size, type }; assets[a.id] = a; }
    a.missing = false; a.type = type; a.url = URL.createObjectURL(f); a.file = f;
    loadAssetEl(a, true);
  }
}
function loadAssetEl(a, autoAdd) {
  if (a.type === 'image') {
    const img = new Image(); img.onload = () => { a.el = img; a.w = img.naturalWidth; a.h = img.naturalHeight; a.duration = a.duration || 3; ready(a, autoAdd); }; img.src = a.url; return;
  }
  const v = document.createElement('video'); v.preload = 'auto'; v.playsInline = true; v.src = a.url;
  v.addEventListener('loadeddata', () => { a.el = v; a.w = v.videoWidth || 1080; a.h = v.videoHeight || 1920; a.duration = v.duration; ready(a, autoAdd); }, { once: true });
  v.addEventListener('seeked', () => { if (!playing) draw(); });
  v.addEventListener('error', () => status('Could not decode ' + a.name + ' (try an MP4/H.264 file).'));
}
function ready(a, autoAdd) {
  const th = document.createElement('canvas'); th.width = th.height = 88; const x = th.getContext('2d');
  const s = Math.max(88 / a.w, 88 / a.h); x.drawImage(a.el, (88 - a.w * s) / 2, (88 - a.h * s) / 2, a.w * s, a.h * s); a.thumb = th;
  if (autoAdd && !S.clips.some(c => c.asset === a.id)) { snap(true); S.clips.push(newClip(a)); }
  status(`Added ${a.name} (${a.duration.toFixed(1)}s).`);
  renderAll(); save();
}
function newClip(a) { return { id: uid(), asset: a.id, in: 0, out: a.duration, speed: 1, look: 'none', zoom: 1, panX: 0, panY: 0, kenburns: false, transition: 'cut', volume: 1, mute: false }; }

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
  const c = clipAt(T); if (!c) return; const local = c.in + (T - c._s) * (c.speed || 1);
  if (local - c.in < .05 || c.out - local < .05) return;
  snap(true); const n = { ...c, id: uid(), in: local, transition: 'cut' }; c.out = local;
  S.clips.splice(S.clips.indexOf(c) + 1, 0, n); sel = { kind: 'clip', id: n.id }; renderAll(); save();
}
function del() {
  if (!sel) return; snap(true);
  if (sel.kind === 'clip') S.clips = S.clips.filter(c => c.id !== sel.id); else S.texts = S.texts.filter(x => x.id !== sel.id);
  sel = null; renderAll(); save();
}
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
    const sp = c.speed || 1;
    words.push({ w: w.w, s: c._s + (Math.max(w.s, c.in) - c.in) / sp, e: c._s + (Math.min(w.e, c.out) - c.in) / sp });
  }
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
    _howto: 'ClipDraft project. Edit clips/texts/fx and paste back into "Apply Claude\'s edit". Times in seconds. Clip in/out are source-clip times; texts use timeline time. Positions x/y are 0-1 of the frame.',
    aspect: S.aspect, fx: S.fx,
    assets: Object.values(assets).map(a => ({ name: a.name, type: a.type, duration: +(a.duration || 0).toFixed(2) })),
    clips: S.clips.map(c => { const { id, _s, _e, _local, asset, ...r } = c; return { asset: assets[asset]?.name, timelineStart: +_s.toFixed(2), ...r, in: +c.in.toFixed(2), out: +c.out.toFixed(2) }; }),
    texts: S.texts.map(({ id, ...r }) => r),
    notes: S.notes.filter(n => !n.done).map(n => ({ at: fmt(n.t), t: n.t, note: n.text })),
    options: { looks: Object.keys(LOOKS), transitions: Object.keys(TRANSITIONS), textAnims: Object.keys(ANIMS), fonts: FONTS, textPresets: Object.keys(TEXT_PRESETS) },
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
  if (Array.isArray(j.texts)) S.texts = j.texts.map(x => ({ ...TEXT_DEFAULT, ...(TEXT_PRESETS[x.preset] || {}), ...x, id: uid() }));
  if (Array.isArray(j.notes)) { /* notes handled: mark all current as done */ S.notes.forEach(n => n.done = true); }
  if (S.texts.some(x => x.behind)) loadSegmenter();
  sel = null; afterLoad(); save();
}

/* ---------------- export ---------------- */
let rec = null, chunks = [];
async function exportVideo() {
  if (!S.clips.length) return status('Nothing to export yet.');
  stop(); exporting = true; resize();
  if (S.texts.some(x => x.behind) && segState !== 'ready') { await loadSegmenter(); }
  ensureAudio(); Object.values(assets).forEach(a => ensureAudio(a));
  const stream = draft.captureStream(30);
  recDest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  const mime = types.find(t => MediaRecorder.isTypeSupported(t));
  rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12e6 }); chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  let done = false;
  rec.onstop = () => {
    if (done) return; done = true;
    const blob = new Blob(chunks, { type: mime }); const url = URL.createObjectURL(blob);
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const a = document.createElement('a'); a.href = url; a.download = `clipdraft-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`; a.click();
    exporting = false; resize(); busy(false); status(`Exported ${ext.toUpperCase()} (${(blob.size / 1e6).toFixed(1)} MB) — check your Downloads.`);
  };
  T = 0; activeClip = null; syncMedia(true);
  await new Promise(r => setTimeout(r, 400));
  busy('Rendering… plays through once in real time. Keep this tab visible.');
  rec.start(250); play();
}
function finishExport() {
  if (!rec || rec.state !== 'recording') return;
  setTimeout(() => { rec.requestData(); rec.stop(); setTimeout(() => rec.onstop && rec.onstop(), 1500); }, 150);
}

/* ---------------- UI: timeline ---------------- */
let pps = 60;
function renderTimeline() {
  const tot = total(), width = Math.max((tot + 5) * pps, $('#tlscroll').clientWidth);
  $('#tlinner').style.width = width + 'px';
  const r = $('#ruler'); r.innerHTML = '';
  const step = pps > 120 ? .5 : pps > 40 ? 1 : pps > 18 ? 2 : 5;
  for (let t = 0; t < tot + 5; t += step) { const d = document.createElement('div'); d.className = 'tick'; d.style.left = t * pps + 'px'; d.textContent = (t % (step * 2) === 0 || step >= 2) ? fmt(t).slice(0, 5) : ''; r.appendChild(d); }
  S.notes.forEach(n => { const d = document.createElement('div'); d.className = 'note'; d.style.left = n.t * pps + 'px'; d.title = n.text; d.onpointerdown = e => { e.stopPropagation(); seek(n.t); }; r.appendChild(d); });
  const tv = $('#trV'); tv.querySelectorAll('.blk').forEach(x => x.remove()); layout();
  S.clips.forEach(c => {
    const a = assets[c.asset] || { name: '?' };
    const b = mkBlock('clip', c, c._s, c._e, `${a.name}`, [c.look !== 'none' && LOOKS[c.look]?.label, c.speed !== 1 && c.speed + 'x', c.transition !== 'cut' && TRANSITIONS[c.transition]].filter(Boolean).join(' · '));
    tv.appendChild(b);
  });
  // text lanes
  const lanes = []; const sorted = [...S.texts].sort((a, b) => a.start - b.start);
  sorted.forEach(L => { let i = lanes.findIndex(end => end <= L.start + 1e-3); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = L.end; L._lane = i; });
  const wrap = $('#trTwrap'); wrap.innerHTML = '';
  const n = Math.max(1, lanes.length);
  for (let i = 0; i < n; i++) {
    const tr = document.createElement('div'); tr.className = 'track'; tr.style.height = '32px'; tr.innerHTML = `<span class="tname">TEXT ${i + 1}</span>`;
    sorted.filter(L => L._lane === i).forEach(L => tr.appendChild(mkBlock('text', L, L.start, L.end, (L.behind ? '◐ ' : '') + L.text.replace(/\n/g, ' '), '')));
    wrap.appendChild(tr);
  }
  draw();
}
function mkBlock(kind, obj, s, e, label, fx) {
  const b = document.createElement('div'); b.className = 'blk ' + (kind === 'clip' ? 'clip' : 'txt') + (sel && sel.id === obj.id ? ' sel' : '');
  b.style.left = s * pps + 'px'; b.style.width = Math.max(6, (e - s) * pps) + 'px';
  b.innerHTML = `<div class="h l"></div>${label}${fx ? `<div class="fx">${fx}</div>` : ''}<div class="h r"></div>`;
  b.onpointerdown = ev => {
    ev.stopPropagation(); sel = { kind, id: obj.id }; renderInspector();
    document.querySelectorAll('.blk.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel');
    const mode = ev.target.classList.contains('l') ? 'l' : ev.target.classList.contains('r') ? 'r' : 'm';
    const x0 = ev.clientX, o = { ...obj }; let moved = false;
    snap(true);
    const mv = e2 => {
      const dt = (e2.clientX - x0) / pps; if (Math.abs(e2.clientX - x0) > 2) moved = true; if (!moved) return;
      if (kind === 'text') {
        if (mode === 'm') { const d = Math.max(-o.start, dt); obj.start = o.start + d; obj.end = o.end + d; }
        if (mode === 'l') obj.start = clamp(o.start + dt, 0, o.end - .1);
        if (mode === 'r') obj.end = Math.max(o.start + .1, o.end + dt);
      } else {
        const a = assets[obj.asset]; const sp = obj.speed || 1;
        if (mode === 'l') obj.in = clamp(o.in + dt * sp, 0, o.out - .1);
        if (mode === 'r') obj.out = clamp(o.out + dt * sp, o.in + .1, a.duration);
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
  if (kind === 'text') { b.style.left = obj.start * pps + 'px'; b.style.width = (obj.end - obj.start) * pps + 'px'; }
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
      <h3>Silence cutter</h3>
      ${field('Threshold dB', `<input type="number" id="silDb" value="${localStorage.getItem('cd.silDb') || -38}" step="1">`)}
      <div class="hint">Select a talking clip, then press <b>✦ Cut silences</b> in the timeline bar. Lower dB = keeps quieter speech.</div>
      <h3>Shortcuts</h3><div class="hint"><kbd>Space</kbd> play/pause · <kbd>S</kbd> split · <kbd>T</kbd> text · <kbd>N</kbd> note · <kbd>Del</kbd> delete · <kbd>←</kbd><kbd>→</kbd> frame · <kbd>Ctrl+Z</kbd> undo</div>`;
    el.querySelectorAll('[data-preset]').forEach(c => c.onclick = () => addText(c.dataset.preset));
    const sd = $('#silDb'); sd.onchange = () => localStorage.setItem('cd.silDb', sd.value);
    wireCaptionPanel(el);
  } else if (sel.kind === 'clip') {
    const a = assets[o.asset] || {};
    el.innerHTML = `<h3>Clip · ${a.name || ''}</h3>
      ${field('Look', `<select data-k="look">${Object.entries(LOOKS).map(([k, v]) => `<option value="${k}" ${o.look === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>`)}
      <div class="chips">${Object.entries(LOOKS).map(([k, v]) => `<span class="chip ${o.look === k ? 'on' : ''}" data-look="${k}">${v.label}</span>`).join('')}</div>
      ${field('Transition in', `<select data-k="transition">${Object.entries(TRANSITIONS).map(([k, v]) => `<option value="${k}" ${o.transition === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
      ${field('Speed', rng('speed', .25, 4, .05, o.speed))}
      ${field('Zoom / crop', rng('zoom', 1, 2.5, .01, o.zoom))}
      ${field('Pan X', rng('panX', -1, 1, .01, o.panX))}
      ${field('Pan Y', rng('panY', -1, 1, .01, o.panY))}
      ${field('Brightness', rng('bright', -.5, .5, .01, o.bright || 0))}
      ${field('Slow push-in', `<input type="checkbox" data-k="kenburns" ${o.kenburns ? 'checked' : ''}>`)}
      ${field('Volume', rng('volume', 0, 2, .05, o.volume ?? 1))}
      ${field('Mute', `<input type="checkbox" data-k="mute" ${o.mute ? 'checked' : ''}>`)}
      <h3>Trim</h3>
      ${field('In (s)', `<input type="number" step=".01" data-k="in" value="${o.in.toFixed(2)}">`)}
      ${field('Out (s)', `<input type="number" step=".01" data-k="out" value="${o.out.toFixed(2)}">`)}
      <div class="row"><button class="small" id="dup">Duplicate</button><button class="small" id="applyAll">Look → all clips</button></div>`;
    el.querySelectorAll('[data-look]').forEach(c => c.onclick = () => { snap(true); o.look = c.dataset.look; renderAll(); save(); });
    $('#dup').onclick = () => { snap(true); const n = { ...o, id: uid() }; S.clips.splice(S.clips.indexOf(o) + 1, 0, n); renderAll(); save(); };
    $('#applyAll').onclick = () => { snap(true); S.clips.forEach(c => c.look = o.look); renderAll(); save(); };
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
      if (k.startsWith('fx.')) S.fx[k.slice(3)] = v; else { const tgt = findSel(); if (k === 'weight') v = +v; tgt[k] = v; if (k === 'behind' && v) loadSegmenter(); }
      const sv = el.querySelector(`[data-v="${k}"]`); if (sv) sv.textContent = (+v).toFixed(+inp.step < 1 ? 2 : 0);
      if (['start', 'end', 'in', 'out', 'speed', 'text', 'look', 'transition', 'behind'].includes(k)) renderTimeline(); else draw();
      save();
    };
    inp.addEventListener(inp.tagName === 'SELECT' || inp.type === 'checkbox' || inp.type === 'color' ? 'change' : 'input', h);
    if (inp.type === 'color') inp.addEventListener('input', h);
  });
}
function renderInspectorTimes() {
  const o = findSel(); if (!o) return;
  for (const k of ['start', 'end', 'in', 'out']) { const i = $(`#inspector [data-k="${k}"]`); if (i && document.activeElement !== i && o[k] !== undefined) i.value = (+o[k]).toFixed(2); }
}

/* ---------------- UI: bin + notes ---------------- */
function renderBin() {
  const b = $('#bin'); b.innerHTML = '';
  Object.values(assets).forEach(a => {
    const d = document.createElement('div'); d.className = 'asset' + (a.missing ? ' missing' : '');
    d.innerHTML = `<div style="min-width:0"><div class="nm">${a.name}</div><div class="meta">${a.missing ? 're-import this file to relink' : (a.duration || 0).toFixed(1) + 's · ' + a.type + ' · click to add'}</div></div>`;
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
  const L = S.texts.find(x => x.id === hit[0]); sel = { kind: 'text', id: L.id }; renderInspector(); renderTimeline();
  snap(true); const ox = L.x, oy = L.y;
  const mv = e2 => { L.x = clamp(ox + (e2.clientX - e.clientX) / r.width, 0, 1); L.y = clamp(oy + (e2.clientY - e.clientY) / r.height, 0, 1);
    // snap to centre
    if (Math.abs(L.x - .5) < .015) L.x = .5;
    draw(); };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); renderInspector(); save(); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
draft.addEventListener('dblclick', () => { const t = $('#inspector textarea'); if (t) { t.focus(); t.select(); } });

/* ---------------- wiring ---------------- */
$('#bImport').onclick = $('#drop').onclick = () => $('#file').click();
$('#file').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
['dragover', 'dragenter'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); $('#drop').classList.add('hover'); }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); $('#drop').classList.remove('hover'); }));
document.addEventListener('drop', e => addFiles([...e.dataTransfer.files]));
$('#bPlay').onclick = () => playing ? stop() : play();
$('#bStart').onclick = () => { stop(); seek(0); };
$('#bBack').onclick = () => { stop(); seek(T - 1 / 30); };
$('#bFwd').onclick = () => { stop(); seek(T + 1 / 30); };
$('#bSplit').onclick = split; $('#bDel').onclick = del; $('#bText').onclick = () => addText();
$('#bSilence').onclick = cutSilences;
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
  if (e.key === ' ') { e.preventDefault(); playing ? stop() : play(); }
  else if (e.key === 's' || e.key === 'S') split();
  else if (e.key === 't' || e.key === 'T') addText();
  else if (e.key === 'n' || e.key === 'N') { stop(); const t = prompt(`Note at ${fmt(T)}:`); if (t) addNote(t); }
  else if (e.key === 'Delete' || e.key === 'Backspace') del();
  else if (e.key === 'ArrowLeft') { stop(); seek(T - (e.shiftKey ? 1 : 1 / 30)); }
  else if (e.key === 'ArrowRight') { stop(); seek(T + (e.shiftKey ? 1 : 1 / 30)); }
  else if (e.key === 'Home') { stop(); seek(0); }
  else if (e.key === 'Escape') { sel = null; renderAll(); }
});
addEventListener('resize', () => renderTimeline());

/* ---------------- boot ---------------- */
(async function boot() {
  try {
    const saved = JSON.parse(localStorage.getItem('clipdraft.project') || 'null');
    if (saved && saved.S) { S = { ...S, ...saved.S }; saved.meta.forEach(m => assets[m.id] = { ...m, missing: true }); }
  } catch (e) { }
  $('#aspect').value = S.aspect;
  // dev/test: ?load=a.mp4,b.mp4 loads files served next to the app
  const q = new URLSearchParams(location.search).get('load');
  if (q) {
    if (q.includes('fresh')) { S = { aspect: '9:16', clips: [], texts: [], notes: [], fx: { grain: 0, vignette: 0, letterbox: 0 } }; for (const k in assets) delete assets[k]; }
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
