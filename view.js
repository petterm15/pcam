/* PCAM — preview zoom (vertical slider, pinch, Ctrl+wheel, drag to pan) and full-screen edit mode. */
'use strict';

/* ================= preview zoom ================= */
const dview = draft.parentNode;
dview.insertAdjacentHTML('beforeend', `<div id="drow"><div id="dbox"></div>
  <div id="zbar"><button class="small" id="zIn" title="Zoom in">+</button><input type="range" id="vZoom" class="vert" min="100" max="800" step="5" value="100" title="Zoom into the preview"><button class="small" id="zOut" title="Zoom out">−</button><span id="zPct">100%</span><button class="small" id="zFit" title="Fit the whole frame">Fit</button></div></div>`);
$('#dbox').appendChild(draft);
let vz = 1, fitW = 0, fitH = 0, userQuality = null;
function fitPreview() {
  const views = $('#views'), cs = getComputedStyle(views), padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const rawOn = $('#rawWrap') && getComputedStyle($('#rawWrap')).display !== 'none';
  const lbl = dview.querySelector('.lbl'), lblH = lbl && getComputedStyle(lbl).display !== 'none' ? lbl.offsetHeight + 6 : 0;
  const zbw = $('#zbar').offsetWidth + 6;
  let aw = views.clientWidth - padX, ah = views.clientHeight - padY - lblH;
  if (rawOn) aw = (aw - 14) / 2;
  aw -= zbw;
  const s = Math.max(.05, Math.min(aw / W, ah / H));
  fitW = Math.floor(W * s); fitH = Math.floor(H * s);
  applyZoom(vz, true);
}
function applyZoom(z, keep, cx = .5, cy = .5) {
  const box = $('#dbox');
  // remember which point of the frame is at (cx, cy) of the box, so zooming keeps it there
  const ow = draft.offsetWidth || fitW, oh = draft.offsetHeight || fitH;
  const fx = (box.scrollLeft + cx * box.clientWidth) / ow, fy = (box.scrollTop + cy * box.clientHeight) / oh;
  vz = clamp(z, 1, 8);
  box.style.width = fitW + 'px'; box.style.height = fitH + 'px';
  draft.style.width = fitW * vz + 'px'; draft.style.height = fitH * vz + 'px';
  box.scrollLeft = fx * fitW * vz - cx * box.clientWidth; box.scrollTop = fy * fitH * vz - cy * box.clientHeight;
  $('#vZoom').value = Math.round(vz * 100); $('#zPct').textContent = Math.round(vz * 100) + '%';
  box.classList.toggle('zoomed', vz > 1.001); $('#zFit').disabled = vz <= 1.001;
  // render sharper while zoomed in
  if (vz > 1.3 && quality < 1) { userQuality = quality; quality = 1; resize(); }
  else if (vz <= 1.3 && userQuality != null) { quality = userQuality; userQuality = null; resize(); }
}
$('#vZoom').oninput = e => applyZoom(+e.target.value / 100);
$('#zIn').onclick = () => applyZoom(vz * 1.25);
$('#zOut').onclick = () => applyZoom(vz / 1.25);
$('#zFit').onclick = () => applyZoom(1);
new ResizeObserver(() => fitPreview()).observe($('#views'));
const _resizeV = resize;
resize = function () { _resizeV(); if (fitW) requestAnimationFrame(fitPreview); };
$('#showRaw').addEventListener('change', () => requestAnimationFrame(fitPreview));
// Ctrl + wheel / trackpad pinch = zoom at the pointer; plain wheel pans when zoomed (unless a layer is selected — that scales it)
$('#dbox').addEventListener('wheel', e => {
  const box = $('#dbox'), r = box.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); applyZoom(vz * Math.exp(-clamp(e.deltaY, -60, 60) * .004), true, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); return; }
  if (vz > 1 && !(sel && sel.kind === 'layer')) { e.preventDefault(); e.stopPropagation(); box.scrollLeft += e.deltaX; box.scrollTop += e.deltaY; }
}, { capture: true, passive: false });
// drag empty space (or middle button / space+drag anywhere) to pan when zoomed
let spaceDown = false;
addEventListener('keydown', e => { if (e.code === 'Space' && vz > 1 && document.activeElement === document.body) spaceDown = true; });
addEventListener('keyup', e => { if (e.code === 'Space') spaceDown = false; });
$('#dbox').addEventListener('pointerdown', e => {
  if (vz <= 1 || (e.pointerType === 'touch' && !e.isPrimary)) return;
  const r = draft.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width, py = (e.clientY - r.top) * H / r.height;
  const onItem = Object.values(textBoxes).some(b => px > b.x - 10 && px < b.x + b.w + 10 && py > b.y - 10 && py < b.y + b.h + 10);
  if (onItem && e.button !== 1 && !spaceDown) return;
  if (e.button === 1 || spaceDown) { e.preventDefault(); e.stopPropagation(); }
  const box = $('#dbox'), x0 = e.clientX, y0 = e.clientY, sl = box.scrollLeft, st = box.scrollTop; box.classList.add('panning');
  const mv = ev => { box.scrollLeft = sl - (ev.clientX - x0); box.scrollTop = st - (ev.clientY - y0); };
  const up = () => { box.classList.remove('panning'); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
}, true);
// two-finger pinch on the preview (phones / tablets)
let vpinch = null;
$('#dbox').addEventListener('touchstart', e => {
  if (e.touches.length !== 2) return; const [a, b] = e.touches, r = $('#dbox').getBoundingClientRect();
  vpinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z: vz, mx: (a.clientX + b.clientX) / 2, my: (a.clientY + b.clientY) / 2, r };
}, { passive: true });
$('#dbox').addEventListener('touchmove', e => {
  if (!vpinch || e.touches.length !== 2) return; e.preventDefault();
  const [a, b] = e.touches, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2, r = vpinch.r;
  applyZoom(vpinch.z * d / vpinch.d, true, (mx - r.left) / r.width, (my - r.top) / r.height);
  const box = $('#dbox'); box.scrollLeft -= mx - vpinch.mx; box.scrollTop -= my - vpinch.my; vpinch.mx = mx; vpinch.my = my;
}, { passive: false });
$('#dbox').addEventListener('touchend', e => { if (e.touches.length < 2) vpinch = null; });
$('#dbox').addEventListener('dblclick', e => { if (vz > 1 && !Object.keys(textBoxes).length) applyZoom(1); });

/* ================= full-screen edit mode ================= */
$('#tc').insertAdjacentHTML('afterend', `<button id="bFs" title="Full-screen edit mode ( \` )">⛶ Full screen</button><span id="fsbtns"><button id="fsPanel" title="Edit panel (P)">☰ Edit</button><button id="fsClips" title="Clips, script & notes">▤ Clips</button><button id="fsCmd" title="Command box">›_</button><button id="fsImport" title="Import">+</button><button id="fsExport" class="acc">Export</button></span>`);
const isFs = () => document.body.classList.contains('fs');
function setFs(on) {
  document.body.classList.toggle('fs', on);
  document.body.classList.remove('fsPanel', 'fsClips', 'fsCmd');
  $('#bFs').textContent = on ? '✕ Exit' : '⛶ Full screen';
  const el = document.documentElement;
  try {
    if (on && el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => { });
    else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => { });
  } catch (e) { }
  if (on && !el.requestFullscreen && !navigator.standalone && !localStorage.getItem('pcam.fsTip')) { localStorage.setItem('pcam.fsTip', '1'); status('Tip: on iPhone, Share → Add to Home Screen opens PCAM without Safari’s bars — even more room.'); }
  requestAnimationFrame(() => { fitPreview(); renderTimeline(); });
}
const fsSide = which => { const cls = which === 'inspector' ? 'fsPanel' : 'fsClips', on = !document.body.classList.contains(cls); document.body.classList.remove('fsPanel', 'fsClips'); document.body.classList.toggle(cls, on); $('#' + which).classList.add('mshow'); requestAnimationFrame(fitPreview); };
document.body.insertAdjacentHTML('beforeend', '<button id="fsClose" title="Close panel">✕ Close</button>');
$('#fsClose').onclick = () => { document.body.classList.remove('fsPanel', 'fsClips'); requestAnimationFrame(fitPreview); };
$('#bFs').onclick = () => setFs(!isFs());
$('#fsCmd').onclick = () => { document.body.classList.toggle('fsCmd'); requestAnimationFrame(fitPreview); if (document.body.classList.contains('fsCmd')) $('#cmdIn').focus(); };
$('#fsPanel').onclick = () => fsSide('inspector');
$('#fsClips').onclick = () => fsSide('left');
$('#fsImport').onclick = () => $('#file').click();
$('#fsExport').onclick = () => $('#bExport') ? $('#bExport').click() : exportVideo();
document.addEventListener('fullscreenchange', () => requestAnimationFrame(fitPreview));
addEventListener('keydown', e => {
  const t = e.target; if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '`') { e.preventDefault(); setFs(!isFs()); }
  else if (e.key === 'Escape' && isFs()) setFs(false);
  else if ((e.key === 'p' || e.key === 'P') && isFs() && !e.ctrlKey && !e.metaKey) fsSide('inspector');
  else if (e.key === 'z' && !e.ctrlKey && !e.metaKey && !e.altKey) { applyZoom(vz > 1 ? 1 : 2); }
});
fitPreview();
