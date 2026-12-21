/* PCAM — pro editing: slip & slide tools, nesting (clips grouped with shared effects),
   multicam (angles lined up by their sound, cut live with 1–4) and motion tracking
   (a blur box, sticker, overlay or text follows something in the video). */
'use strict';

/* ================= timeline tools: Select (V), Slip (Y), Slide (U) ================= */
let tlTool = 'select';
$('#bScope').insertAdjacentHTML('beforebegin', '<button class="small" id="bSlip" title="Y — drag a clip to show an earlier / later part of it, without moving it">⇔ Slip</button><button class="small" id="bSlide" title="U — drag a clip along the timeline; the clips around it get longer / shorter">⇄ Slide</button><button class="small" id="bMc" title="Line up 2–4 camera angles by their sound, then cut between them while it plays">▦ Multicam</button>');
function setTool(t) {
  tlTool = tlTool === t ? 'select' : t;
  $('#bSlip').classList.toggle('on', tlTool === 'slip'); $('#bSlide').classList.toggle('on', tlTool === 'slide');
  document.body.classList.toggle('toolSlip', tlTool === 'slip'); document.body.classList.toggle('toolSlide', tlTool === 'slide');
  return tlTool === 'slip' ? 'Slip tool: drag a clip left / right to change which part of it plays (its place and length stay). Esc or Y again to stop.'
    : tlTool === 'slide' ? 'Slide tool: drag a clip to move it between its neighbours — the clip before gets longer, the one after shorter. Esc or U again to stop.'
    : 'Back to the normal tool.';
}
$('#bSlip').onclick = () => status(setTool('slip'));
$('#bSlide').onclick = () => status(setTool('slide'));
const fr = () => 1 / (+exportFps() || 30);
function slipClip(c, d) {
  const a = assets[c.asset]; if (!c || c.freeze || !a || a.type !== 'video') return 'Slip works on video clips.';
  const nd = clamp(d, -c.in, (a.duration || c.out) - c.out); if (Math.abs(nd) < 1e-4) return 'Can’t slip further — that’s the edge of the recording.';
  c.in += nd; c.out += nd; return `Slipped: now plays ${fmt(c.in)}–${fmt(c.out)} of ${assetName(a)}.`;
}
function slideLimits(c) {
  const i = S.clips.indexOf(c), p = S.clips[i - 1], n = S.clips[i + 1];
  if (!p || !n) return null;
  const pa = assets[p.asset], ps = p.speed || 1, ns = n.speed || 1;
  const lo = Math.max(p.freeze ? .1 - p.hold : (p.in + .1 - p.out) / ps, n.freeze ? -1e9 : -n.in / ns);
  const hi = Math.min(p.freeze ? 1e9 : ((pa ? pa.duration : p.out) - p.out) / ps, n.freeze ? n.hold - .1 : (n.out - .1 - n.in) / ns);
  return { p, n, lo, hi, ps, ns };
}
function slideClip(c, d) {
  if (isRamp(c)) return 'Slide doesn’t work on speed-ramped clips.';
  const L = slideLimits(c); if (!L) return 'Slide needs a clip on both sides.';
  if (isRamp(L.p) || isRamp(L.n) || L.p.reverse || L.n.reverse) return 'Slide doesn’t work next to reversed or speed-ramped clips.';
  const nd = clamp(d, L.lo, L.hi); if (Math.abs(nd) < 1e-4) return 'Can’t slide further.';
  if (L.p.freeze) L.p.hold += nd; else L.p.out += nd * L.ps;
  if (L.n.freeze) L.n.hold -= nd; else L.n.in += nd * L.ns;
  return `Slid ${nd > 0 ? 'right' : 'left'} ${Math.abs(nd).toFixed(2)}s.`;
}
// the tools act on clip blocks in the timeline
const _mkBlockPro = mkBlock;
mkBlock = function (kind, obj, s, e, label, fx) {
  const b = _mkBlockPro(kind, obj, s, e, label, fx); b.dataset.id = obj.id;
  if (kind === 'clip' && obj.nest && S.nests && S.nests[obj.nest]) { b.classList.add('nested'); b.title = '⊞ in nest “' + S.nests[obj.nest].name + '”'; }
  if (kind !== 'clip') return b;
  const orig = b.onpointerdown;
  b.onpointerdown = ev => {
    if (tlTool === 'select' || ev.button > 0) return orig(ev);
    ev.stopPropagation(); ev.preventDefault();
    sel = { kind: 'clip', id: obj.id }; multi = []; renderInspector();
    snap(true); const x0 = ev.clientX, keep = JSON.stringify(S.clips); let raf = 0, last = '';
    const mv = e2 => {
      const dt = (e2.clientX - x0) / pps; S.clips = JSON.parse(keep); const c = S.clips.find(x => x.id === obj.id);
      last = tlTool === 'slip' ? slipClip(c, -dt * (c.speed || 1)) : slideClip(c, dt);
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderTimeline(); layout(); const cc = S.clips.find(x => x.id === obj.id); if (cc) { T = tlTool === 'slip' ? cc._s : cc._s; activeClip = null; syncMedia(true); } status(last); });
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!last) undoStack.pop(); renderAll(); save(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  return b;
};

/* ================= nesting: clips that act as one ================= */
const NEST_FX = ['bright', 'contrast', 'sat', 'temp', 'hue'];
function nestOf(c) { return c && c.nest && S.nests && S.nests[c.nest] ? S.nests[c.nest] : null; }
function nestMembers(id) { return S.clips.filter(c => c.nest === id); }
function nestSelected() {
  const ids = [sel, ...multi].filter(x => x && x.kind === 'clip').map(x => x.id);
  let list = S.clips.filter(c => ids.includes(c.id));
  if (list.length < 2) { const c = sel && sel.kind === 'clip' ? findSel() : clipAt(T), i = S.clips.indexOf(c); if (c && S.clips[i + 1]) list = [c, S.clips[i + 1]]; }
  if (list.length < 2) return 'Select two or more clips (Shift+click), then Nest.';
  snap(true); S.nests = S.nests || {};
  const id = uid(), name = 'Nest ' + (Object.keys(S.nests).length + 1);
  S.nests[id] = { name, look: 'none', zoom: 1 };
  const at = S.clips.indexOf(list[0]), rest = S.clips.filter(c => !list.includes(c));
  list.forEach(c => { c.nest = id; }); rest.splice(Math.min(at, rest.length), 0, ...list); S.clips = rest; nestOrder = S.clips.map(c => c.id);
  sel = { kind: 'clip', id: list[0].id }; multi = list.slice(1).map(c => ({ kind: 'clip', id: c.id }));
  renderAll(); save();
  return `Nested ${list.length} clips as “${name}”. They move together, and the Nest settings (look, colour, zoom) apply to all of them.`;
}
function unNest(id) {
  if (!id || !S.nests || !S.nests[id]) return 'That clip isn’t in a nest.';
  snap(true); const n = S.nests[id];
  nestMembers(id).forEach(c => { delete c.nest; });  // effects of the nest go away with it
  delete S.nests[id]; renderAll(); save(); return `Un-nested “${n.name}” — the clips are separate again.`;
}
// shared effects: merged on top of each clip's own settings
const _kfEvalNest = kfEval;
kfEval = function (o, local) {
  const r = _kfEvalNest(o, local); const n = o && o.asset !== undefined && o.in !== undefined ? nestOf(o) : null; if (!n) return r;
  const C = r === o ? { ...o } : r;
  for (const k of NEST_FX) if (n[k]) C[k] = (C[k] || 0) + n[k];
  if (n.look && n.look !== 'none' && LOOKS[n.look] && (!C.look || C.look === 'none')) C.look = n.look;
  if (n.zoom && n.zoom !== 1) C.zoom = (C.zoom || 1) * n.zoom;
  return C;
};
// moving one clip of a nest moves the whole nest
let nestOrder = null;
function fixNests() {
  if (!S.nests) return;
  for (const id of Object.keys(S.nests)) {
    const mem = nestMembers(id); if (!mem.length) { delete S.nests[id]; continue; }
    const pos = mem.map(c => S.clips.indexOf(c)); if (pos[pos.length - 1] - pos[0] === mem.length - 1) continue;
    // the member that moved the most since last time is the one being dragged
    let anchor = mem[0];
    if (nestOrder) { let best = -1; for (const c of mem) { const was = nestOrder.indexOf(c.id), d = was < 0 ? 0 : Math.abs(was - S.clips.indexOf(c)); if (d > best) { best = d; anchor = c; } } }
    const before = mem.slice(0, mem.indexOf(anchor)), after = mem.slice(mem.indexOf(anchor) + 1);
    const rest = S.clips.filter(c => c.nest !== id || c === anchor), ai = rest.indexOf(anchor);
    rest.splice(ai, 1, ...before, anchor, ...after); S.clips = rest;
  }
  nestOrder = S.clips.map(c => c.id);
}
const _saveNest = save;
save = function () { const before = S.clips.map(c => c.id).join(); fixNests(); if (S.clips.map(c => c.id).join() !== before) renderAll(); return _saveNest.apply(this, arguments); };
// a bracket above nested clips in the timeline
HOOKS.timeline.push(() => {
  const tv = $('#trV'); if (!tv || !S.nests) return; tv.querySelectorAll('.nestBar').forEach(x => x.remove()); layout();
  for (const id of Object.keys(S.nests)) {
    const mem = nestMembers(id); if (!mem.length) continue;
    const d = document.createElement('div'); d.className = 'nestBar'; d.style.left = mem[0]._s * pps + 'px'; d.style.width = Math.max(8, (mem[mem.length - 1]._e - mem[0]._s) * pps) + 'px';
    d.textContent = '⊞ ' + S.nests[id].name; d.title = 'Nest — click to select all of it';
    d.onpointerdown = e => { e.stopPropagation(); sel = { kind: 'clip', id: mem[0].id }; multi = mem.slice(1).map(c => ({ kind: 'clip', id: c.id })); renderTimeline(); renderInspector(); status(`“${S.nests[id].name}”: ${mem.length} clips. Its settings are at the top of the Edit panel.`); };
    tv.appendChild(d);
  }
});

/* ================= multicam ================= */
// FFT cross-correlation of sound "onsets" finds how far apart the recordings started
function fftInPlace(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
function onsets(pcm, rate = 16000, hz = 100) {
  const hop = rate / hz, n = Math.floor(pcm.length / hop), env = new Float64Array(n);
  for (let j = 0; j < n; j++) { let s = 0; for (let i = j * hop, e = i + hop; i < e; i++) s += pcm[i] * pcm[i]; env[j] = Math.log(1e-6 + Math.sqrt(s / hop)); }
  const o = new Float64Array(n); for (let j = 1; j < n; j++) o[j] = Math.max(0, env[j] - env[j - 1]);
  let m = 0; for (let j = 0; j < n; j++) m += o[j]; m /= n || 1; let v = 0; for (let j = 0; j < n; j++) { o[j] -= m; v += o[j] * o[j]; } v = Math.sqrt(v) || 1; for (let j = 0; j < n; j++) o[j] /= v;
  return o;
}
// returns seconds: ref time t matches other's time t + off
function soundOffset(ref, oth, hz = 100) {
  let n = 1; while (n < ref.length + oth.length) n <<= 1;
  const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
  ar.set(ref); br.set(oth); fftInPlace(ar, ai); fftInPlace(br, bi);
  for (let i = 0; i < n; i++) { const r = br[i] * ar[i] + bi[i] * ai[i], im = bi[i] * ar[i] - br[i] * ai[i]; ar[i] = r; ai[i] = im; }
  fftInPlace(ar, ai, true);
  let best = -1e9, at = 0, sum = 0; for (let i = 0; i < n; i++) { sum += Math.abs(ar[i]); if (ar[i] > best) { best = ar[i]; at = i; } }
  const lag = at > n / 2 ? at - n : at; return { off: lag / hz, conf: best / (sum / n || 1) };
}
let mcViewOn = false;
async function createMulticam(ids, oneSound) {
  const angles = ids.map(id => assets[id]).filter(a => a && a.type === 'video').slice(0, 4);
  if (angles.length < 2) return 'Pick 2–4 videos for the angles.';
  busy('Lining up the angles by their sound…');
  try {
    const on = [];
    for (const a of angles) { busy(`Listening to ${assetName(a).slice(0, 30)}…`); on.push(onsets(await pcm16k(a))); }
    const offs = [0], weak = [];
    for (let i = 1; i < angles.length; i++) { const r = soundOffset(on[0], on[i]); offs.push(r.off); if (r.conf < 6) weak.push(i + 1); }
    // the stretch where every angle has picture
    const t0 = Math.max(0, ...offs.map(o => -o)), t1 = Math.min(...angles.map((a, i) => a.duration - offs[i]));
    if (t1 - t0 < .5) return 'These recordings don’t overlap in time — can’t make a multicam from them.';
    snap(true); S.mcs = S.mcs || {};
    const g = uid(); S.mcs[g] = { angles: angles.map((a, i) => ({ asset: a.id, off: offs[i] })), name: 'Multicam ' + (Object.keys(S.mcs).length + 1) };
    layout(); const startAt = layout();
    const c = { ...newClip(angles[0]), in: t0 + offs[0], out: t1 + offs[0], mc: { g, ang: 0 } };
    if (oneSound) c.mute = true;
    S.clips.push(c);
    if (oneSound) { const x = newAud(angles[0], startAt); x.in = t0; x.out = t1; x.mcSound = g; S.audio.push(x); }
    sel = { kind: 'clip', id: c.id }; multi = []; mcViewOn = true; renderAll(); save(); stop(); seek(startAt); showMcView();
    return `Multicam ready: ${angles.length} angles lined up${weak.length ? ` (angle ${weak.join(', ')} had little matching sound — check it lines up)` : ''}. Press play, then tap an angle (or press 1–${angles.length}) to cut to it.`;
  } finally { busy(false); }
}
function mcOf(c) { return c && c.mc && S.mcs && S.mcs[c.mc.g] ? S.mcs[c.mc.g] : null; }
function switchAngle(c, k) {
  const m = mcOf(c); if (!m || !m.angles[k]) return false;
  const cur = m.angles[c.mc.ang], nx = m.angles[k], a = assets[nx.asset]; if (!a) return false;
  const master = c.in - cur.off, len = c.out - c.in, ni = master + nx.off;
  if (ni < -.01 || ni + len > (a.duration || 0) + .01) return false;
  c.asset = nx.asset; c.in = Math.max(0, ni); c.out = Math.min(a.duration, ni + len); c.mc = { g: c.mc.g, ang: k }; return true;
}
function cutToAngle(k) {
  layout(); const c = clipAt(T), m = mcOf(c); if (!m) return 'Go to a multicam clip first.';
  if (!m.angles[k]) return `There's no angle ${k + 1}.`;
  if (c.mc.ang === k) return `Already on angle ${k + 1}.`;
  if (T - c._s < .08) { snap(true); if (!switchAngle(c, k)) return `Angle ${k + 1} has no picture here.`; activeClip = null; renderAll(); save(); return `Angle ${k + 1}.`; }
  const keepSel = sel; sel = { kind: 'clip', id: c.id }; split();
  const n = S.clips[S.clips.indexOf(c) + 1];
  if (!n || n === c || !n.mc) { sel = keepSel; return 'Couldn’t cut here.'; }
  if (!switchAngle(n, k)) { undo(); return `Angle ${k + 1} has no picture here.`; }
  activeClip = null; renderAll(); save(); return `Cut to angle ${k + 1} at ${fmt(T)}.`;
}
// the angle viewer: small live pictures of every angle
document.body.insertAdjacentHTML('beforeend', '<div id="mcView"><div class="mcHead"><b>Multicam</b><span>tap an angle or press 1–4 while it plays</span><button class="small" id="mcClose">✕</button></div><div id="mcGrid"></div></div>');
$('#mcClose').onclick = () => { mcViewOn = false; showMcView(); };
const mcEls = {};
function mcEl(a) { let v = mcEls[a.id]; if (v && v._url === a.url) return v; v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = a.url; v._url = a.url; return mcEls[a.id] = v; }
function showMcView() {
  const c = clipAt(T), m = mcOf(c), el = $('#mcView');
  const on = mcViewOn && !!m; el.classList.toggle('on', on); if (!on) { Object.values(mcEls).forEach(v => v.pause()); return; }
  const key = c.mc.g + m.angles.length; if (el._key !== key) {
    el._key = key;
    $('#mcGrid').innerHTML = m.angles.map((x, i) => `<div class="mcA" data-k="${i}"><canvas width="192" height="108"></canvas><span>${i + 1} · ${esc(assetName(assets[x.asset]) || '?').slice(0, 18)}</span></div>`).join('');
    $('#mcGrid').querySelectorAll('.mcA').forEach(d => d.onpointerdown = e => { e.preventDefault(); status(cutToAngle(+d.dataset.k)); });
  }
}
let mcLast = 0;
HOOKS.afterDraw.push(() => {
  if (!mcViewOn) return; const now = performance.now(); if (now - mcLast < 90) return; mcLast = now;
  const c = clipAt(T), m = mcOf(c); showMcView(); if (!m) return;
  const master = c.in - m.angles[c.mc.ang].off + (srcAt(c, T - c._s) - c.in);
  m.angles.forEach((x, i) => {
    const a = assets[x.asset], box = $(`#mcGrid .mcA[data-k="${i}"]`); if (!a || !box) return;
    box.classList.toggle('live', i === c.mc.ang);
    const v = mcEl(a), want = master + x.off;
    if (playing) { if (v.paused) v.play().catch(() => { }); if (Math.abs(v.currentTime - want) > .3) v.currentTime = want; }
    else { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - want) > .05) v.currentTime = want; }
    const cv = box.querySelector('canvas'), g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
    if (v.readyState >= 2) { const s = Math.min(cv.width / v.videoWidth, cv.height / v.videoHeight), w = v.videoWidth * s, h = v.videoHeight * s; g.drawImage(v, (cv.width - w) / 2, (cv.height - h) / 2, w, h); }
  });
});
HOOKS.stop.push(() => Object.values(mcEls).forEach(v => v.pause()));
function mcDialog() {
  const vids = Object.values(assets).filter(a => a.type === 'video' && !a.missing);
  if (vids.length < 2) return status('Import 2–4 videos of the same moment from different cameras first (the clip list on the left).');
  const m = $('#ctxMenu');
  m.innerHTML = `<div style="padding:8px 10px;max-width:320px"><b>Multicam</b><div class="hint" style="margin:4px 0 8px">Tick the angles (2–4). They're lined up by their sound, so each camera needs to have recorded sound.</div>
    ${vids.map((a, i) => `<label style="display:flex;gap:6px;align-items:center;margin:3px 0"><input type="checkbox" class="mcPick" value="${a.id}" ${i < 4 ? 'checked' : ''}> ${esc(assetName(a)).slice(0, 34)}</label>`).join('')}
    <label style="display:flex;gap:6px;align-items:center;margin:8px 0"><input type="checkbox" id="mcOne" checked> Use the sound of angle 1 all the way</label>
    <div class="row"><button class="small" id="mcGo">Make multicam</button><button class="small" id="mcNo">Cancel</button></div></div>`;
  m.style.display = 'flex'; m.style.left = '50%'; m.style.top = '20%'; m.style.transform = 'translateX(-50%)';
  const close = () => { m.style.display = 'none'; m.style.transform = ''; };
  $('#mcNo').onclick = close;
  $('#mcGo').onclick = async () => { const ids = [...m.querySelectorAll('.mcPick:checked')].map(x => x.value), one = $('#mcOne').checked; close(); status(await createMulticam(ids, one)); };
}
$('#bMc').onclick = () => { const c = clipAt(T); if (mcOf(c) && !mcViewOn) { mcViewOn = true; showMcView(); return status('Angle viewer open.'); } mcDialog(); };

/* ================= motion tracking ================= */
const trkC = document.createElement('canvas'), trkX = trkC.getContext('2d', { willReadFrequently: true });
function grayFrame() {
  const s = 320 / Math.max(W, H); trkC.width = Math.round(W * s); trkC.height = Math.round(H * s);
  trkX.drawImage(frameC, 0, 0, trkC.width, trkC.height);
  const d = trkX.getImageData(0, 0, trkC.width, trkC.height).data, g = new Float32Array(trkC.width * trkC.height);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114;
  return { g, w: trkC.width, h: trkC.height, s };
}
function patchAt(F, cx, cy, r) {
  const n = 2 * r + 1, p = new Float32Array(n * n);
  for (let y = -r, k = 0; y <= r; y++) for (let x = -r; x <= r; x++, k++) { const px = clamp(Math.round(cx + x), 0, F.w - 1), py = clamp(Math.round(cy + y), 0, F.h - 1); p[k] = F.g[py * F.w + px]; }
  let m = 0; for (const v of p) m += v; m /= p.length; let s = 0; for (let k = 0; k < p.length; k++) { p[k] -= m; s += p[k] * p[k]; }
  return { p, norm: Math.sqrt(s) || 1, r };
}
// best match (zero-mean normalised correlation) of a template near (cx, cy)
function matchNear(F, tpl, cx, cy, R) {
  const r = tpl.r, n = 2 * r + 1; let best = -2, bx = cx, by = cy;
  for (let dy = -R; dy <= R; dy += 1) for (let dx = -R; dx <= R; dx += 1) {
    const x0 = Math.round(cx + dx), y0 = Math.round(cy + dy); if (x0 - r < 0 || y0 - r < 0 || x0 + r >= F.w || y0 + r >= F.h) continue;
    let m = 0; for (let y = -r; y <= r; y++) { const row = (y0 + y) * F.w; for (let x = -r; x <= r; x++) m += F.g[row + x0 + x]; } m /= n * n;
    let num = 0, den = 0, k = 0;
    for (let y = -r; y <= r; y++) { const row = (y0 + y) * F.w; for (let x = -r; x <= r; x++, k++) { const v = F.g[row + x0 + x] - m; num += v * tpl.p[k]; den += v * v; } }
    const sc = num / ((Math.sqrt(den) || 1) * tpl.norm); if (sc > best) { best = sc; bx = x0; by = y0; }
  }
  return { x: bx, y: by, score: best };
}
let trackStop = false;
async function trackMotion(o, kind) {
  o = o || findSel(); kind = kind || (sel && sel.kind);
  if (!o || (kind !== 'layer' && kind !== 'text')) return 'Select a blur box, sticker, overlay, shape or text first, put it on the thing to follow, then Track.';
  const t0 = Math.max(T, o.start), t1 = o.end; if (t1 - t0 < .2) return 'Move the playhead to where the tracking should start (inside the item).';
  if (!clipAt(t0)) return 'There’s no video under the playhead to track.';
  stop(); trackStop = false; busyCancelTrack(true);
  const keepT = T; const L0 = kfEval(kind === 'layer' ? { ...LAYER_DEF, ...o } : o, t0 - o.start);
  const box = textBoxes[o.id];
  try {
    await frameAt(t0);
    let F = grayFrame(); const s = F.s;
    let cx = L0.x * W * s, cy = L0.y * H * s;
    const bw = box && box.w ? box.w * s : 40, bh = box && box.h ? box.h * s : 40;
    // a patch with enough detail to follow: grow it until it isn't flat
    let r = Math.round(clamp(Math.max(bw, bh) * .45, 9, 22)), tpl = patchAt(F, cx, cy, r);
    while (tpl.norm / (2 * r + 1) < 10 && r < 34) { r += 4; tpl = patchAt(F, cx, cy, r); }
    const first = { ...tpl, p: tpl.p.slice() };
    const step = 1 / 15, pts = [[+(t0 - o.start).toFixed(3), L0.x, L0.y]];
    let lost = null, lastClip = clipAt(t0);
    for (let t = t0 + step; t < t1 - 1e-3; t += step) {
      if (trackStop) { lost = 'stopped'; break; }
      busy(`Tracking… ${Math.round((t - t0) / (t1 - t0) * 100)}%\nPress Stop to keep what's tracked so far.`);
      const c = clipAt(t); if (c !== lastClip) { lost = 'cut'; break; }
      await frameAt(t); F = grayFrame();
      let m = matchNear(F, tpl, cx, cy, 14);
      if (m.score < .55) { const m2 = matchNear(F, first, cx, cy, 24); if (m2.score > m.score) m = m2; }
      if (m.score < .4) { lost = 'lost'; break; }
      cx = m.x; cy = m.y;
      // let the template follow slow changes in look
      const nw = patchAt(F, cx, cy, r); for (let k = 0; k < tpl.p.length; k++) tpl.p[k] = tpl.p[k] * .8 + nw.p[k] * .2;
      let sq = 0; for (const v of tpl.p) sq += v * v; tpl.norm = Math.sqrt(sq) || 1;
      pts.push([+(t - o.start).toFixed(3), cx / s / W, cy / s / H]);
    }
    if (pts.length < 3) return lost === 'lost' ? 'Couldn’t follow it — try putting the box right on something with clear detail.' : 'Nothing to track there.';
    // light smoothing so it doesn't jitter
    const sm = pts.map((p, i) => { if (i === 0 || i === pts.length - 1) return p; const a = pts[i - 1], b = pts[i + 1]; return [p[0], (a[1] + 2 * p[1] + b[1]) / 4, (a[2] + 2 * p[2] + b[2]) / 4]; });
    snap(true); o.kf = o.kf || {}; o.kfLin = { ...(o.kfLin || {}), x: 1, y: 1 };
    const tA = sm[0][0], tB = sm[sm.length - 1][0];
    for (const k of ['x', 'y']) { const old = (o.kf[k] || []).filter(q => q[0] < tA - 1e-3 || q[0] > tB + 1e-3); o.kf[k] = [...old, ...sm.map(p => [p[0], +p[k === 'x' ? 1 : 2].toFixed(4)])].sort((a, b) => a[0] - b[0]); }
    renderAll(); save();
    const got = `Tracked ${(tB - tA).toFixed(1)}s`;
    return lost === 'cut' ? `${got} — stopped at the cut (track the next clip separately).` : lost === 'lost' ? `${got}, then lost it (it moved too fast or got covered). Move the box at that point and Track again to continue.` : lost === 'stopped' ? `${got} — stopped.` : `${got} — it now follows the movement. Scrub to check; drag the box at any point and Track again to fix it.`;
  } finally { busy(false); busyCancelTrack(false); seek(keepT); draw(); }
}
function busyCancelTrack(on) {
  let b = $('#trkStop');
  if (!b) { $('#busy').style.flexDirection = 'column'; $('#busy').style.gap = '14px'; $('#busy').insertAdjacentHTML('beforeend', '<button id="trkStop">Stop</button>'); b = $('#trkStop'); b.onclick = () => { trackStop = true; }; }
  b.style.display = on ? '' : 'none';
}
function clearTrack(o) { o = o || findSel(); if (!o || !o.kf) return 'Nothing tracked.'; snap(true); delete o.kf.x; delete o.kf.y; if (o.kfLin) { delete o.kfLin.x; delete o.kfLin.y; } renderAll(); save(); return 'Tracking removed.'; }

/* ================= inspector: slip / slide / nest / multicam / track ================= */
const _riPro = renderInspector;
renderInspector = function () {
  _riPro();
  const el = $('#inspector'); if (!el || !sel) return;
  const o = findSel(); if (!o) return;
  const head = el.querySelector('h3');
  if (sel.kind === 'clip') {
    const n = nestOf(o), m = mcOf(o), sz = [sel, ...multi].filter(x => x.kind === 'clip').length;
    let h = `<div class="proBox">
      <div class="proRow"><span>Slip</span><button class="small" data-pro="slip-" title="Show an earlier part (1 frame)">◀</button><button class="small" data-pro="slip+" title="Show a later part (1 frame)">▶</button><span>Slide</span><button class="small" data-pro="slide-" title="Move 1 frame left">◀</button><button class="small" data-pro="slide+" title="Move 1 frame right">▶</button></div>`;
    if (m) h += `<div class="proRow"><span>Angle</span>${m.angles.map((x, i) => `<button class="small ${o.mc.ang === i ? 'on' : ''}" data-ang="${i}">${i + 1}</button>`).join('')}<button class="small" data-pro="mcview">▦ Viewer</button></div>`;
    if (n) h += `<h3>⊞ ${esc(n.name)}</h3>
      <div class="row"><label>Name</label><input type="text" id="nestName" value="${esc(n.name)}"></div>
      <div class="row"><label>Look</label><select id="nestLook">${Object.keys(LOOKS).map(k => `<option value="${k}" ${n.look === k ? 'selected' : ''}>${LOOKS[k].label || k}</option>`).join('')}</select></div>
      ${[['bright', 'Brightness', -.5, .5, .01], ['contrast', 'Contrast', -.5, .5, .01], ['sat', 'Saturation', -1, 1, .01], ['temp', 'Warmth', -1, 1, .01], ['zoom', 'Zoom', .5, 3, .01]].map(([k, l, a, b, st]) => `<div class="row"><label>${l}</label><input type="range" data-nest="${k}" min="${a}" max="${b}" step="${st}" value="${n[k] ?? (k === 'zoom' ? 1 : 0)}"></div>`).join('')}
      <div class="proRow"><button class="small" data-pro="nestsel">Select all of it</button><button class="small" data-pro="unnest">Un-nest</button></div>`;
    else h += `<div class="proRow"><button class="small" data-pro="nest">⊞ Nest ${sz > 1 ? sz + ' selected clips' : 'with the next clip'}</button></div>`;
    h += '</div>';
    (head || el.firstChild) ? (head || el.firstElementChild).insertAdjacentHTML('afterend', h) : el.insertAdjacentHTML('afterbegin', h);
  } else if (sel.kind === 'layer' || sel.kind === 'text') {
    const has = o.kfLin && o.kfLin.x;
    const h = `<div class="proBox"><div class="proRow"><button class="small" data-pro="track">◎ Track motion</button>${has ? '<button class="small" data-pro="untrack">Remove tracking</button>' : ''}</div>
      <div class="hint">Put it on the thing to follow (a face, a product, a car), move the playhead to where it starts, then Track — it follows until the item ends or the shot changes.</div></div>`;
    (head || el.firstElementChild).insertAdjacentHTML('afterend', h);
  }
  el.querySelectorAll('[data-pro]').forEach(b => b.onclick = async () => {
    const k = b.dataset.pro, c = findSel();
    if (k === 'slip-' || k === 'slip+') { snap(true); status(slipClip(c, (k === 'slip+' ? 1 : -1) * fr())); renderAll(); save(); seek(c._s ?? T); }
    if (k === 'slide-' || k === 'slide+') { snap(true); status(slideClip(c, (k === 'slide+' ? 1 : -1) * fr())); renderAll(); save(); }
    if (k === 'nest') status(nestSelected());
    if (k === 'unnest') status(unNest(c.nest));
    if (k === 'nestsel') { const mem = nestMembers(c.nest); sel = { kind: 'clip', id: mem[0].id }; multi = mem.slice(1).map(x => ({ kind: 'clip', id: x.id })); renderTimeline(); renderInspector(); }
    if (k === 'mcview') { mcViewOn = true; showMcView(); }
    if (k === 'track') status(await trackMotion());
    if (k === 'untrack') status(clearTrack());
  });
  el.querySelectorAll('[data-ang]').forEach(b => b.onclick = () => { const c = findSel(); snap(true); if (!switchAngle(c, +b.dataset.ang)) { undoStack.pop(); return status('That angle has no picture for this part.'); } activeClip = null; renderAll(); save(); status(`Switched to angle ${+b.dataset.ang + 1}.`); });
  const nn = $('#nestName'); if (nn) { nn.onkeydown = e => e.stopPropagation(); nn.onchange = () => { const n = nestOf(findSel()); if (n) { snap(true); n.name = nn.value.trim() || n.name; renderTimeline(); save(); } }; }
  const nl = $('#nestLook'); if (nl) nl.onchange = () => { const n = nestOf(findSel()); if (n) { snap(true); n.look = nl.value; draw(); save(); } };
  el.querySelectorAll('[data-nest]').forEach(i => { i.onpointerdown = () => snap(true); i.oninput = () => { const n = nestOf(findSel()); if (n) { n[i.dataset.nest] = +i.value; draw(); save(); } }; });
};

/* ================= keys and commands ================= */
document.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'y') { status(setTool('slip')); e.preventDefault(); }
  else if (k === 'u') { status(setTool('slide')); e.preventDefault(); }
  else if (e.key === 'Escape' && tlTool !== 'select') { const t = tlTool; status(setTool(t)); }
  else if (/^[1-4]$/.test(e.key) && mcOf(clipAt(T))) { e.preventDefault(); status(cutToAngle(+e.key - 1)); }
});
CMDS.unshift(
  [/^slip( tool)?$/, () => setTool('slip')],
  [/^slide( tool)?$/, () => setTool('slide')],
  [/^slip (left|back|earlier|right|forward|later)?\s*(\d+(?:\.\d+)?)?\s*(s|sec|seconds?|frames?|f)?$/, m => { const c = sel && sel.kind === 'clip' ? findSel() : clipAt(T); if (!c) return 'Select a clip.'; const v = +(m[2] || 1) * (/^f/.test(m[3] || 'f') ? fr() : 1), dir = /left|back|earlier/.test(m[1] || '') ? -1 : 1; snap(true); const r = slipClip(c, dir * v); renderAll(); save(); return r; }],
  [/^slide (left|back|earlier|right|forward|later)\s*(\d+(?:\.\d+)?)?\s*(s|sec|seconds?|frames?|f)?$/, m => { const c = sel && sel.kind === 'clip' ? findSel() : clipAt(T); if (!c) return 'Select a clip.'; const v = +(m[2] || 1) * (/^f/.test(m[3] || 'f') ? fr() : 1), dir = /left|back|earlier/.test(m[1]) ? -1 : 1; snap(true); const r = slideClip(c, dir * v); renderAll(); save(); return r; }],
  [/^(nest|group|compound)( (these|them|the clips|selected( clips)?|clips))?$/, () => nestSelected()],
  [/^(un-?nest|ungroup)( (this|it))?$/, () => { const c = sel && sel.kind === 'clip' ? findSel() : clipAt(T); return unNest(c && c.nest); }],
  [/^(make |create |start )?(a )?multi-?cam(era)?$/, () => { mcDialog(); return 'Pick the angles.'; }],
  [/^(cut to |switch to |use )?(angle|cam(era)?) ([1-4])$/, m => cutToAngle(+m[4] - 1)],
  [/^track( (it|this|motion|the (face|object|person|thing)))?$/, () => { trackMotion().then(r => { status(r); }); return 'Tracking…'; }],
  [/^(remove|clear|delete) (the )?track(ing)?$/, () => clearTrack()]
);
