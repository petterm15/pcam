/* PCAM — colour grading (lift / gamma / gain wheels, curves, 3D LUTs), scopes,
   cross dissolve and reverse playback. */
'use strict';

/* ================= wheels + curves → an SVG colour table the canvas filter can use ================= */
document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs id="gradeDefs"></defs></svg>');
const GRADE_DEF = () => ({ lift: [0, 0], liftY: 0, gamma: [0, 0], gammaY: 0, gain: [0, 0], gainY: 0, curves: { m: [[0, 0], [1, 1]], r: [[0, 0], [1, 1]], g: [[0, 0], [1, 1]], b: [[0, 0], [1, 1]] } });
const wheelRgb = ([dx, dy], m) => { const mag = Math.hypot(dx, dy), th = Math.atan2(-dy, dx); return [0, 1, 2].map(i => mag * m * Math.cos(th - i * 2 * Math.PI / 3)); };
function monotone(pts) {          // Fritsch–Carlson monotone cubic through the curve points
  const p = [...pts].sort((a, b) => a[0] - b[0]), n = p.length;
  if (n < 2) return x => x;
  const dx = [], m = [], t = new Array(n);
  for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0] || 1e-6; m[i] = (p[i + 1][1] - p[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) { if (m[i] === 0) { t[i] = t[i + 1] = 0; continue; } const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b; if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; } }
  return x => {
    if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0; while (x > p[i + 1][0]) i++;
    const h = dx[i], u = (x - p[i][0]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p[i][1] + (u3 - 2 * u2 + u) * h * t[i] + (-2 * u3 + 3 * u2) * p[i + 1][1] + (u3 - u2) * h * t[i + 1];
  };
}
const isIdentity = g => !g || (['lift', 'gamma', 'gain'].every(k => !g[k][0] && !g[k][1] && !g[k + 'Y']) && Object.values(g.curves).every(c => c.length === 2 && c[0][0] === 0 && c[0][1] === 0 && c[1][0] === 1 && c[1][1] === 1));
const gradeIds = new Map();
function gradeFilter(C) {
  const g = C.grade; if (isIdentity(g)) return '';
  const key = JSON.stringify(g); if (gradeIds.has(key)) return ` url(#${gradeIds.get(key)})`;
  const lift = wheelRgb(g.lift, .15).map(v => v + g.liftY * .25), gam = wheelRgb(g.gamma, .5).map(v => v + g.gammaY * .8), gain = wheelRgb(g.gain, .4).map(v => v + g.gainY * .6);
  const cm = monotone(g.curves.m), cc = ['r', 'g', 'b'].map(k => monotone(g.curves[k]));
  const tables = [0, 1, 2].map(ch => { const vals = []; for (let i = 0; i < 64; i++) { const x = i / 63; let v = x * (1 + gain[ch]) + lift[ch] * (1 - x); v = Math.pow(clamp(v, 0, 1), 1 / Math.max(.2, 1 + gam[ch])); v = cc[ch](clamp(cm(v), 0, 1)); vals.push(clamp(v, 0, 1).toFixed(4)); } return vals.join(' '); });
  const id = 'gr' + gradeIds.size;
  $('#gradeDefs').insertAdjacentHTML('beforeend', `<filter id="${id}" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="table" tableValues="${tables[0]}"/><feFuncG type="table" tableValues="${tables[1]}"/><feFuncB type="table" tableValues="${tables[2]}"/></feComponentTransfer></filter>`);
  gradeIds.set(key, id); if (gradeIds.size > 400) { gradeIds.clear(); $('#gradeDefs').innerHTML = ''; }
  return ` url(#${id})`;
}
HOOKS.filter.push(gradeFilter);

/* ================= 3D LUTs (.cube) on the GPU ================= */
const lutMem = {};       // name -> {N, data: Uint8Array}
let lutDb = null;
function lutStore() { return lutDb || (lutDb = new Promise((res, rej) => { const r = indexedDB.open('pcam-luts', 1); r.onupgradeneeded = () => r.result.createObjectStore('luts', { keyPath: 'name' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); }
async function lutSave(o) { const db = await lutStore(); return new Promise(r => { const t = db.transaction('luts', 'readwrite'); t.objectStore('luts').put(o); t.oncomplete = r; }); }
async function lutLoadAll() { try { const db = await lutStore(); return await new Promise(r => { const q = db.transaction('luts').objectStore('luts').getAll(); q.onsuccess = () => r(q.result); q.onerror = () => r([]); }); } catch (e) { return []; } }
function parseCube(txt) {
  let N = 0; const vals = [];
  for (const line of txt.split(/\r?\n/)) {
    const l = line.trim(); if (!l || l[0] === '#') continue;
    if (/^LUT_3D_SIZE/i.test(l)) { N = +l.split(/\s+/)[1]; continue; }
    if (/^(TITLE|DOMAIN_|LUT_1D)/i.test(l)) { if (/^LUT_1D/i.test(l)) throw new Error('1D LUTs are not supported — use a 3D .cube'); continue; }
    const p = l.split(/\s+/).map(Number); if (p.length === 3 && p.every(v => !isNaN(v))) vals.push(p);
  }
  if (!N || vals.length < N * N * N) throw new Error('Not a valid 3D .cube file');
  const data = new Uint8Array(N * N * N * 4);
  // atlas: x = b*N + r, y = g   (cube order: r fastest, then g, then b)
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const v = vals[r + g * N + b * N * N], o = (g * N * N + b * N + r) * 4;
    data[o] = clamp(v[0], 0, 1) * 255; data[o + 1] = clamp(v[1], 0, 1) * 255; data[o + 2] = clamp(v[2], 0, 1) * 255; data[o + 3] = 255;
  }
  return { N, data };
}
// a few built-in looks made as LUTs
function makeLut(fn, N = 17) {
  const data = new Uint8Array(N * N * N * 4);
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) { const o = fn(r / (N - 1), g / (N - 1), b / (N - 1)), i = (g * N * N + b * N + r) * 4; data[i] = clamp(o[0], 0, 1) * 255; data[i + 1] = clamp(o[1], 0, 1) * 255; data[i + 2] = clamp(o[2], 0, 1) * 255; data[i + 3] = 255; }
  return { N, data, builtin: true };
}
const luma = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
const sCurve = x => clamp(x + .18 * (x - .5) * (1 - Math.abs(2 * x - 1)), 0, 1);
Object.assign(lutMem, {
  'Teal & orange': makeLut((r, g, b) => { const y = luma(r, g, b), k = clamp((y - .45) * 2.2, -1, 1); return [r + .08 * k + .03, g + .01 * k, b - .1 * k - .02].map(sCurve); }),
  'Bleach bypass': makeLut((r, g, b) => { const y = luma(r, g, b); return [r, g, b].map(c => { const m = c * .45 + y * .55; return m < .5 ? 2 * m * y : 1 - 2 * (1 - m) * (1 - y); }); }),
  'Film print': makeLut((r, g, b) => [r * .92 + .05, g * .9 + .05, b * .82 + .08].map(v => .5 + (v - .5) * 1.12)),
  'Cross process': makeLut((r, g, b) => [Math.pow(r, .8), g * 1.05, b * .7 + .15]),
  'Cold blue': makeLut((r, g, b) => [r * .88, g * .97, Math.min(1, b * 1.1 + .04)]),
  'Golden hour': makeLut((r, g, b) => [Math.min(1, r * 1.08 + .04), g * 1.01 + .02, b * .82]),
  'Noir': makeLut((r, g, b) => { const y = luma(r, g, b), c = clamp((y - .5) * 1.5 + .5, 0, 1); return [c, c, c]; }),
});
lutLoadAll().then(list => list.forEach(l => lutMem[l.name] = { N: l.N, data: l.data }));
let gl = null, glC = null, glProg = null, glImg = null, glLut = null, glLutName = '';
function glInit() {
  glC = document.createElement('canvas');
  gl = glC.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true }); if (!gl) return false;
  const vs = 'attribute vec2 p; varying vec2 uv; void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }';
  const fs = `precision mediump float; uniform sampler2D img, lut; uniform float N, mixv; varying vec2 uv;
    vec3 L(vec3 c){ float b = c.b * (N - 1.); float b0 = floor(b); float b1 = min(b0 + 1., N - 1.); float f = b - b0;
      vec2 p0 = vec2((b0 * N + c.r * (N - 1.) + .5) / (N * N), (c.g * (N - 1.) + .5) / N);
      vec2 p1 = vec2((b1 * N + c.r * (N - 1.) + .5) / (N * N), (c.g * (N - 1.) + .5) / N);
      return mix(texture2D(lut, p0).rgb, texture2D(lut, p1).rgb, f); }
    void main(){ vec4 c = texture2D(img, uv); gl_FragColor = vec4(mix(c.rgb, L(c.rgb), mixv), 1.); }`;
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  glProg = gl.createProgram(); gl.attachShader(glProg, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(glProg, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(glProg); gl.useProgram(glProg);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(glProg, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  glImg = tex(); glLut = tex();
  gl.uniform1i(gl.getUniformLocation(glProg, 'img'), 0); gl.uniform1i(gl.getUniformLocation(glProg, 'lut'), 1);
  return true;
}
function applyLut(name, mixv) {
  const L = lutMem[name]; if (!L) return;
  if (!gl && !glInit()) return;
  if (glC.width !== W || glC.height !== H) { glC.width = W; glC.height = H; gl.viewport(0, 0, W, H); }
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, glImg); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frameC);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, glLut);
  if (glLutName !== name) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, L.N * L.N, L.N, 0, gl.RGBA, gl.UNSIGNED_BYTE, L.data); glLutName = name; }
  gl.uniform1f(gl.getUniformLocation(glProg, 'N'), L.N); gl.uniform1f(gl.getUniformLocation(glProg, 'mixv'), mixv);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  fctx.save(); fctx.setTransform(1, 0, 0, 1, 0, 0); fctx.globalCompositeOperation = 'copy'; fctx.drawImage(glC, 0, 0); fctx.restore();
}
HOOKS.frame.push((c, C) => { if (C.lut && lutMem[C.lut]) applyLut(C.lut, C.lutMix ?? 1); });

/* ================= cross dissolve (blends the end of the previous clip into this one) ================= */
TRANSITIONS.dissolve = 'Cross dissolve';
TRANSITIONS.dissolvelong = 'Cross dissolve (slow)';
const tailC = document.createElement('canvas'), tailX = tailC.getContext('2d'); let tailId = null;
HOOKS.frameEnd.push((c, C, a, L) => {
  const d = C.transition === 'dissolvelong' ? 1.2 : .6;
  if ((C.transition === 'dissolve' || C.transition === 'dissolvelong') && L < d) {
    const i = S.clips.indexOf(c), prev = S.clips[i - 1]; if (!prev) return;
    const al = 1 - L / d;
    if (tailId === prev.id && tailC.width === W) { fctx.globalAlpha = al; fctx.drawImage(tailC, 0, 0); fctx.globalAlpha = 1; return; }
    const pa = assets[prev.asset];
    if (pa && pa.el && (pa.type === 'image' || (pa !== a && pa.el.readyState >= 2))) {
      if (pa.type !== 'image' && !playing) { const want = prev.freeze ? prev.in : prev.reverse ? prev.in : prev.out - .04; if (Math.abs(pa.el.currentTime - want) > .05 && !pa.el.seeking) pa.el.currentTime = want; }
      fctx.save(); fctx.globalAlpha = al; coverDraw(fctx, pa.el, pa.w, pa.h, W, H, { ...prev, _local: clipLen(prev), transition: 'cut', outro: 'none' }, 1, prev.fit === 'cover' || !prev.fit ? 'cover' : 'fit'); fctx.restore();
    }
    return;
  }
  if (tailC.width !== W || tailC.height !== H) { tailC.width = W; tailC.height = H; }
  tailX.drawImage(frameC, 0, 0); tailId = c.id;
});

/* ================= reverse: frames are cached (JPEG) once, then played backwards ================= */
const revCache = {};
const revKey = c => `${c.asset}|${(+c.in).toFixed(3)}|${(+c.out).toFixed(3)}`;
function revState(c) { const e = revCache[revKey(c)]; return !e ? 'preparing…' : e.state === 'ready' ? 'ready' : e.state === 'error' ? 'failed: ' + e.err : `preparing ${Math.round(e.progress * 100)}%`; }
async function buildReverse(c) {
  const key = revKey(c); if (revCache[key]) return; const a = assets[c.asset];
  if (!a || !a.url || a.type !== 'video') return;
  const e = revCache[key] = { state: 'building', progress: 0, frames: [], bm: new Map(), fps: 30 };
  if (c.out - c.in > 40) { e.state = 'error'; e.err = 'clip longer than 40s — split it first'; status('Reverse works on pieces up to 40s — split the clip first.'); return; }
  try {
    const v = document.createElement('video'); v.src = a.url; v.muted = true; v.preload = 'auto';
    await new Promise((r, j) => { v.onloadeddata = r; v.onerror = () => j(new Error('cannot decode')); });
    const sc = Math.min(1, 1280 / Math.max(a.w, a.h)), cw = Math.round(a.w * sc), ch = Math.round(a.h * sc);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const x = cv.getContext('2d');
    const n = Math.max(1, Math.ceil((c.out - c.in) * e.fps));
    for (let i = 0; i < n; i++) {
      v.currentTime = Math.min(c.out - .001, c.in + i / e.fps);
      await new Promise(r => v.addEventListener('seeked', r, { once: true }));
      x.drawImage(v, 0, 0, cw, ch);
      e.frames.push(await new Promise(r => cv.toBlob(r, 'image/jpeg', .88)));
      e.progress = (i + 1) / n; if (i % 10 === 0) { status(`Preparing reverse… ${Math.round(e.progress * 100)}%`); if (sel && sel.kind === 'clip') { const h = document.querySelector('#inspector [data-k="reverse"] + .hint'); if (h) h.textContent = revState(c); } }
    }
    try {
      ensureAudio(); const buf = await audioCtx.decodeAudioData(await (await fetch(a.url)).arrayBuffer());
      const s0 = Math.floor(c.in * buf.sampleRate), s1 = Math.min(buf.length, Math.floor(c.out * buf.sampleRate)), rb = audioCtx.createBuffer(buf.numberOfChannels, Math.max(1, s1 - s0), buf.sampleRate);
      for (let ch2 = 0; ch2 < buf.numberOfChannels; ch2++) { const src = buf.getChannelData(ch2).subarray(s0, s1), dst = rb.getChannelData(ch2); for (let i = 0; i < src.length; i++) dst[i] = src[src.length - 1 - i]; }
      e.audio = rb;
    } catch (err) { /* clip has no sound */ }
    e.state = 'ready'; status('Reverse ready.'); draw(); if (sel && sel.kind === 'clip') renderInspector();
  } catch (err) { e.state = 'error'; e.err = err.message; status('Reverse failed: ' + err.message); }
}
function revFrame(e, i) {
  i = clamp(i, 0, e.frames.length - 1);
  const want = [i, i - 1, i - 2, i - 3, i - 4, i - 5, i + 1];
  for (const j of want) if (j >= 0 && j < e.frames.length && !e.bm.has(j)) { e.bm.set(j, null); createImageBitmap(e.frames[j]).then(b => { e.bm.set(j, b); if (j === i && !playing) draw(); }); }
  if (e.bm.size > 60) for (const [k, b] of e.bm) { if (Math.abs(k - i) > 20) { if (b) b.close(); e.bm.delete(k); } if (e.bm.size <= 40) break; }
  for (let d = 0; d < 8; d++) { const b = e.bm.get(i + d) || e.bm.get(i - d); if (b) return b; }
  return null;
}
HOOKS.source.push(c => {
  if (!c.reverse || c.freeze) return null;
  const e = revCache[revKey(c)]; if (!e) { buildReverse(c); return null; } if (e.state !== 'ready') return null;
  const src = srcAt(c, T - c._s); return revFrame(e, Math.round((src - c.in) * e.fps));
});
let revSrc = null, revFor = null;
function revAudioStop() { if (revSrc) { try { revSrc.stop(); } catch (e) { } revSrc = null; revFor = null; } }
HOOKS.tick.push(() => {
  const c = clipAt(T);
  if (!playing || !c || !c.reverse) { revAudioStop(); return; }
  const e = revCache[revKey(c)]; if (!e || e.state !== 'ready' || !e.audio) return;
  if (revFor === c.id) return;
  revAudioStop(); ensureAudio();
  const g = audioCtx.createGain(); g.gain.value = (c.mute || (S.tracks.video && S.tracks.video.mute)) ? 0 : (c.volume ?? 1); g.connect(audioCtx.destination); g.connect(recDest);
  revSrc = audioCtx.createBufferSource(); revSrc.buffer = e.audio; revSrc.playbackRate.value = c.speed || 1; revSrc.connect(g);
  revSrc.start(0, clamp((T - c._s) * (c.speed || 1), 0, e.audio.duration - .01)); revFor = c.id;
});
HOOKS.stop.push(revAudioStop);

/* ================= scopes ================= */
let scopeMode = localStorage.getItem('pcam.scope') || 'off', scopeLast = 0;
const scS = document.createElement('canvas'), scX = scS.getContext('2d', { willReadFrequently: true });
function drawScope() {
  const cv = $('#scopes'); if (scopeMode === 'off') { cv.style.display = 'none'; return; }
  const now = performance.now(); if (now - scopeLast < 120) return; scopeLast = now;
  cv.style.display = 'block'; const x = cv.getContext('2d'), w = cv.width, h = cv.height;
  const sw = 160, sh = Math.round(160 * H / W); scS.width = sw; scS.height = sh; scX.drawImage(draft, 0, 0, sw, sh);
  const d = scX.getImageData(0, 0, sw, sh).data;
  x.globalCompositeOperation = 'source-over'; x.fillStyle = 'rgba(0,0,0,.88)'; x.fillRect(0, 0, w, h);
  x.strokeStyle = '#222'; x.lineWidth = 1; for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(0, h * i / 4); x.lineTo(w, h * i / 4); x.stroke(); }
  if (scopeMode === 'histogram') {
    const bins = [new Uint32Array(128), new Uint32Array(128), new Uint32Array(128)];
    for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) bins[c][d[i + c] >> 1]++;
    const mx = Math.max(...bins.map(b => Math.max(...b))) || 1; x.globalCompositeOperation = 'lighter';
    ['rgba(255,60,60,.8)', 'rgba(60,255,60,.8)', 'rgba(60,120,255,.8)'].forEach((col, c) => { x.fillStyle = col; for (let i = 0; i < 128; i++) { const bh = Math.sqrt(bins[c][i] / mx) * h; x.fillRect(i * w / 128, h - bh, w / 128 + .5, bh); } });
  } else if (scopeMode === 'waveform' || scopeMode === 'parade') {
    const img = x.createImageData(w, h), o = img.data, par = scopeMode === 'parade';
    for (let yy = 0; yy < sh; yy++) for (let xx = 0; xx < sw; xx++) {
      const i = (yy * sw + xx) * 4;
      if (!par) { const Y = .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2], px = Math.floor(xx * w / sw), py = Math.floor(h - 1 - Y / 255 * (h - 1)), j = (py * w + px) * 4; o[j] = Math.min(255, o[j] + 40); o[j + 1] = Math.min(255, o[j + 1] + 40); o[j + 2] = Math.min(255, o[j + 2] + 40); o[j + 3] = 255; }
      else for (let c = 0; c < 3; c++) { const px = Math.floor((c * sw + xx) * w / (sw * 3)), py = Math.floor(h - 1 - d[i + c] / 255 * (h - 1)), j = (py * w + px) * 4; o[j + c] = Math.min(255, o[j + c] + 60); o[j + 3] = 255; }
    }
    x.putImageData(img, 0, 0);
  } else if (scopeMode === 'vectorscope') {
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 6;
    x.strokeStyle = '#333'; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.moveTo(cx - R, cy); x.lineTo(cx + R, cy); x.moveTo(cx, cy - R); x.lineTo(cx, cy + R); x.stroke();
    // skin-tone line
    x.strokeStyle = '#555'; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(-2.15) * R, cy + Math.sin(-2.15) * R); x.stroke();
    x.fillStyle = 'rgba(255,255,255,.18)';
    for (let i = 0; i < d.length; i += 8) { const r = d[i], g = d[i + 1], b = d[i + 2], cb = (-.1687 * r - .3313 * g + .5 * b) / 128, cr = (.5 * r - .4187 * g - .0813 * b) / 128; x.fillRect(cx + cb * R, cy - cr * R, 1.5, 1.5); }
  }
  x.globalCompositeOperation = 'source-over'; x.fillStyle = '#888'; x.font = '10px Inter'; x.fillText(scopeMode, 6, 12);
}
HOOKS.afterDraw.push(drawScope);
function setScope(m) { scopeMode = m; localStorage.setItem('pcam.scope', m); $('#bScope').textContent = m === 'off' ? 'Scopes' : 'Scope: ' + m; $('#bScope').classList.toggle('acc', m !== 'off'); scopeLast = 0; draw(); }
$('#bScope').onclick = () => { const order = ['off', 'histogram', 'waveform', 'parade', 'vectorscope']; setScope(order[(order.indexOf(scopeMode) + 1) % order.length]); };
setScope(scopeMode);

/* ================= colour wheels + curves UI (clip inspector) ================= */
let curveCh = 'm';
function gradePanel(o) {
  const L = Object.keys(lutMem);
  return `<h3 id="gradeHead">Colour wheels &amp; curves</h3>
    <div class="wheels">${['lift', 'gamma', 'gain'].map(k => `<div class="wh"><canvas width="84" height="84" data-wheel="${k}"></canvas><span>${{ lift: 'Shadows', gamma: 'Midtones', gain: 'Highlights' }[k]}</span><input type="range" min="-1" max="1" step=".01" data-wy="${k}" value="${o.grade ? o.grade[k + 'Y'] : 0}"></div>`).join('')}</div>
    <div class="chips" style="margin-top:6px">${[['m', 'Master'], ['r', 'Red'], ['g', 'Green'], ['b', 'Blue']].map(([k, l]) => `<span class="chip ${curveCh === k ? 'on' : ''}" data-cch="${k}">${l}</span>`).join('')}</div>
    <canvas id="curveEd" width="260" height="170"></canvas>
    <div class="hint" style="margin:2px 0 6px">Curves: click to add a point, drag it, double-click to remove.</div>
    <div class="row"><button class="small" id="grReset">Reset wheels &amp; curves</button><button class="small" id="grAll">Grade → all clips</button></div>
    <h3>LUT</h3>
    ${field('LUT', `<select id="lutSel"><option value="">None</option>${L.map(n => `<option ${o.lut === n ? 'selected' : ''}>${n.replace(/</g, '&lt;')}</option>`).join('')}</select>`)}
    ${field('Strength', `<input type="range" min="0" max="1" step=".01" id="lutMix" value="${o.lutMix ?? 1}">`)}
    <div class="row"><button class="small" id="lutImp">Import .cube LUT</button><input type="file" id="lutFile" accept=".cube" class="fileIn"></div>`;
}
function drawWheel(cv, val) {
  const x = cv.getContext('2d'), r = cv.width / 2;
  if (!cv._bg) { const img = x.createImageData(cv.width, cv.height); for (let j = 0; j < cv.height; j++) for (let i = 0; i < cv.width; i++) { const dx = (i - r) / r, dy = (j - r) / r, m = Math.hypot(dx, dy); if (m > 1) continue; const rgb = wheelRgb([dx, dy], 1).map(v => clamp(.5 + v * .45 * m, 0, 1) * 255), k = (j * cv.width + i) * 4; img.data[k] = rgb[0] * .7; img.data[k + 1] = rgb[1] * .7; img.data[k + 2] = rgb[2] * .7; img.data[k + 3] = 255; } cv._bg = img; }
  x.putImageData(cv._bg, 0, 0);
  x.strokeStyle = '#000'; x.beginPath(); x.moveTo(r, 4); x.lineTo(r, cv.height - 4); x.moveTo(4, r); x.lineTo(cv.width - 4, r); x.stroke();
  x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 2; x.beginPath(); x.arc(r + val[0] * r, r + val[1] * r, 5, 0, Math.PI * 2); x.fill(); x.stroke();
}
function drawCurve(cv, g) {
  const x = cv.getContext('2d'), w = cv.width, h = cv.height;
  x.fillStyle = '#050505'; x.fillRect(0, 0, w, h); x.strokeStyle = '#222'; x.lineWidth = 1;
  for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(w * i / 4, 0); x.lineTo(w * i / 4, h); x.moveTo(0, h * i / 4); x.lineTo(w, h * i / 4); x.stroke(); }
  x.strokeStyle = '#333'; x.beginPath(); x.moveTo(0, h); x.lineTo(w, 0); x.stroke();
  const col = { m: '#fff', r: '#ff5050', g: '#50ff70', b: '#5090ff' };
  for (const ch of ['r', 'g', 'b', 'm']) {
    const f = monotone(g.curves[ch]); x.strokeStyle = col[ch]; x.globalAlpha = ch === curveCh ? 1 : .25; x.lineWidth = ch === curveCh ? 2 : 1; x.beginPath();
    for (let i = 0; i <= w; i += 2) { const v = clamp(f(i / w), 0, 1); i ? x.lineTo(i, h - v * h) : x.moveTo(i, h - v * h); } x.stroke();
  }
  x.globalAlpha = 1; x.fillStyle = '#fff';
  for (const [px, py] of g.curves[curveCh]) { x.beginPath(); x.arc(px * w, h - py * h, 4, 0, Math.PI * 2); x.fill(); }
}
function wireGrade(el, o) {
  const g = () => { if (!o.grade) o.grade = GRADE_DEF(); return o.grade; };
  const view = o.grade || GRADE_DEF();
  el.querySelectorAll('[data-wheel]').forEach(cv => {
    const k = cv.dataset.wheel; drawWheel(cv, view[k]);
    cv.onpointerdown = e => {
      snap(true); cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect();
      const set = ev => { let dx = (ev.clientX - r.left) / r.width * 2 - 1, dy = (ev.clientY - r.top) / r.height * 2 - 1; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } if (m < .06) dx = dy = 0; g()[k] = [+dx.toFixed(3), +dy.toFixed(3)]; drawWheel(cv, g()[k]); draw(); };
      set(e); cv.onpointermove = set; cv.onpointerup = () => { cv.onpointermove = null; save(); renderTimeline(); };
    };
    cv.ondblclick = () => { snap(true); g()[k] = [0, 0]; drawWheel(cv, g()[k]); draw(); save(); };
  });
  el.querySelectorAll('[data-wy]').forEach(inp => inp.oninput = () => { snap(); g()[inp.dataset.wy + 'Y'] = +inp.value; draw(); save(); });
  el.querySelectorAll('[data-cch]').forEach(c => c.onclick = () => { curveCh = c.dataset.cch; renderInspector(); });
  const cv = $('#curveEd'); drawCurve(cv, view);
  cv.onpointerdown = e => {
    snap(true); const r = cv.getBoundingClientRect(), pts = g().curves[curveCh];
    const P = ev => [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp(1 - (ev.clientY - r.top) / r.height, 0, 1)];
    const [px, py] = P(e); let i = pts.findIndex(p => Math.hypot(p[0] - px, (p[1] - py) * .65) < .05);
    if (i < 0) { pts.push([px, py]); pts.sort((a, b) => a[0] - b[0]); i = pts.findIndex(p => p[0] === px && p[1] === py); }
    const pt = pts[i]; cv.setPointerCapture(e.pointerId);
    cv.onpointermove = ev => { const [nx, ny] = P(ev); const k = pts.indexOf(pt); const lo = k > 0 ? pts[k - 1][0] + .01 : 0, hi = k < pts.length - 1 ? pts[k + 1][0] - .01 : 1; pt[0] = (k === 0 || k === pts.length - 1) && pts.length > 1 && (pt[0] === 0 || pt[0] === 1) ? pt[0] : clamp(nx, lo, hi); pt[1] = ny; drawCurve(cv, g()); draw(); };
    cv.onpointerup = () => { cv.onpointermove = null; save(); };
    drawCurve(cv, g()); draw();
  };
  cv.ondblclick = e => { const r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = 1 - (e.clientY - r.top) / r.height, pts = g().curves[curveCh]; const i = pts.findIndex(p => Math.hypot(p[0] - px, p[1] - py) < .06); if (i > 0 && i < pts.length - 1) { snap(true); pts.splice(i, 1); drawCurve(cv, g()); draw(); save(); } };
  $('#grReset').onclick = () => { snap(true); delete o.grade; renderInspector(); renderTimeline(); save(); };
  $('#grAll').onclick = () => { snap(true); S.clips.forEach(c => { c.grade = o.grade ? JSON.parse(JSON.stringify(o.grade)) : undefined; c.lut = o.lut; c.lutMix = o.lutMix; }); renderAll(); save(); status('Grade + LUT applied to every clip.'); };
  $('#lutSel').onchange = e => { snap(true); o.lut = e.target.value || undefined; if (o.lutMix == null) o.lutMix = 1; renderTimeline(); save(); };
  $('#lutMix').oninput = e => { snap(); o.lutMix = +e.target.value; draw(); save(); };
  $('#lutImp').onclick = () => $('#lutFile').click();
  $('#lutFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const L = parseCube(await f.text()), name = f.name.replace(/\.cube$/i, ''); lutMem[name] = L; await lutSave({ name, N: L.N, data: L.data }); snap(true); o.lut = name; o.lutMix = 1; glLutName = ''; renderInspector(); renderTimeline(); save(); status(`LUT “${name}” imported (${L.N}³) — saved on this device.`); }
    catch (err) { status('LUT import failed: ' + err.message); }
  };
}
const _riGrade = renderInspector;
renderInspector = function () {
  _riGrade();
  const o = findSel(); if (!o || !sel || sel.kind !== 'clip') return;
  const el = $('#inspector'), anchor = [...el.querySelectorAll('h3')].find(h => h.textContent === 'Effects');
  if (!anchor) return;
  anchor.insertAdjacentHTML('beforebegin', gradePanel(o)); wireGrade(el, o);
};
ATTR_KEYS.push('grade', 'lut', 'lutMix');
COLOR_KEYS.push('grade', 'lut');

/* ================= commands ================= */
CMDS.unshift(
  [/^(lut|look lut|apply lut)\s+(.+)$/, (m, t) => { const n = Object.keys(lutMem).find(k => k.toLowerCase() === m[2].trim()); if (!n) return 'LUTs: ' + Object.keys(lutMem).join(', ') + '.'; return each(targetClips(t), c => { c.lut = n; c.lutMix = 1; }, `LUT: ${n}.`); }],
  [/^(teal (and|&) orange|bleach bypass|film print|cross process|cold blue|golden hour|noir)$/, (m, t) => { const n = Object.keys(lutMem).find(k => k.toLowerCase().replace('&', 'and') === m[1].replace('&', 'and')); return each(targetClips(t), c => { c.lut = n; c.lutMix = 1; }, `LUT: ${n}.`); }],
  [/^(cross )?dissolve( transition)?$/, (m, t) => each(targetClips(t), c => c.transition = 'dissolve', 'Cross dissolve.')],
  [/^(reverse|play backwards|rewind)( it| this| clip)?$/, (m, t) => each(targetClips(t), c => { c.reverse = !c.reverse; }, 'Reverse toggled.')],
  [/^(speed )?ramp (montage|hero|bullet( time)?|flash in|flash out|speed up|slow down|none|off)$/, (m, t) => { const k = { montage: 'montage', hero: 'hero', bullet: 'bullet', 'bullet time': 'bullet', 'flash in': 'flashin', 'flash out': 'flashout', 'speed up': 'rampup', 'slow down': 'rampdown', none: 'none', off: 'none' }[m[2]]; return each(targetClips(t), c => c.ramp = k, `Speed ramp: ${RAMPS[k]}.`); }],
  [/^scopes?( (off|histogram|waveform|parade|vectorscope))?$/, m => { setScope(m[2] || (scopeMode === 'off' ? 'waveform' : 'off')); return 'Scope: ' + scopeMode; }],
  [/^(add )?(a )?marker( (.+))?$/, m => { addMarker(m[4] || ''); return 'Marker added.'; }],
);
