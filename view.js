/* PCAM — preview zoom (vertical slider, pinch, Ctrl+wheel, drag to pan) and full-screen edit mode. */
'use strict';

/* ================= preview zoom ================= */
const dview = draft.parentNode;
dview.insertAdjacentHTML('beforeend', `<div id="drow"><div id="dbox"></div>
  <div id="zbar"><button class="small" id="zIn" title="Zoom in">+</button><input type="range" id="vZoom" class="vert" min="100" max="800" step="5" value="100" title="Zoom into the preview"><button class="small" id="zOut" title="Zoom out">−</button><span id="zPct">100%</span><button class="small" id="zFit" title="Fit the whole frame">Fit</button></div></div>`);
$('#dbox').appendChild(draft);
let theaterOn = false, vz = 1, fitW = 0, fitH = 0, userQuality = null;
function fitPreview() {
  const views = $('#views'), cs = getComputedStyle(views), padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const rawOn = $('#rawWrap') && getComputedStyle($('#rawWrap')).display !== 'none';
  const lbl = dview.querySelector('.lbl'), lblH = lbl && getComputedStyle(lbl).display !== 'none' ? lbl.offsetHeight + 6 : 0;
  const zbw = $('#zbar').offsetWidth + 6;
  let aw = views.clientWidth - padX, ah = views.clientHeight - padY - lblH;
  if (rawOn) aw = (aw - 14) / 2;
  aw -= zbw;
  if (theaterOn) return sizeTheater();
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
const isFs = () => document.body.classList.contains('fs'); let fsByEdit = false;
function setFs(on) {
  document.body.classList.toggle('fs', on);
  document.body.classList.remove('fsPanel', 'fsClips', 'fsCmd');
  $('#bFs').textContent = on ? '✕ Exit' : '⛶ Full screen';
  const el = document.documentElement;
  try {
    if (on && el.requestFullscreen && !document.fullscreenElement) { fsByEdit = true; el.requestFullscreen({ navigationUI: 'hide' }).catch(() => { fsByEdit = false; }); }
    else if (!on && document.fullscreenElement && fsByEdit) { fsByEdit = false; document.exitFullscreen().catch(() => { }); }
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

/* ================= full-screen viewer: just the video, as big as the screen allows ================= */
document.body.insertAdjacentHTML('beforeend', `<div id="theater"><div id="thHint">swipe down or ✕ to go back to editing</div><div id="thStage"></div>
  <div id="thBar"><button id="thPlay" class="acc">▶</button><input type="range" id="thScrub" min="0" max="1000" value="0"><span id="thTc">0:00</span><button id="thClose" title="Exit (Esc)">✕</button></div></div>`);
$('#tc').insertAdjacentHTML('beforebegin', '<button id="bWatch" title="Watch full screen (V)">⛶ Watch</button>');
let thHide = 0, thQ = null;
function sizeTheater() {
  const st = $('#thStage'), s = Math.min(st.clientWidth / W, st.clientHeight / H) || 1;
  draft.style.width = Math.floor(W * s) + 'px'; draft.style.height = Math.floor(H * s) + 'px';
}
function thPoke() { $('#theater').classList.remove('idle'); clearTimeout(thHide); thHide = setTimeout(() => playing && $('#theater').classList.add('idle'), 2500); }
function setTheater(on) {
  if (on === theaterOn) return;
  theaterOn = on; const th = $('#theater');
  th.classList.toggle('on', on); document.body.classList.toggle('theater', on);
  if (on) {
    if (vz > 1) applyZoom(1);
    $('#thStage').appendChild(draft);
    if (quality < 1) { thQ = quality; quality = 1; resize(); }
    try { if (th.requestFullscreen && !document.fullscreenElement) th.requestFullscreen({ navigationUI: 'hide' }).catch(() => { }); } catch (e) { }
    sizeTheater(); thPoke(); thLoop();
  } else {
    $('#dbox').appendChild(draft);
    if (thQ != null) { quality = thQ; thQ = null; resize(); }
    if (document.fullscreenElement === th) document.exitFullscreen().catch(() => { });
    requestAnimationFrame(fitPreview);
  }
}
function thLoop() {
  if (!theaterOn) return;
  const tot = total() || 1;
  if (document.activeElement !== $('#thScrub')) $('#thScrub').value = Math.round(T / tot * 1000);
  $('#thTc').textContent = fmt(T) + ' / ' + fmt(tot);
  $('#thPlay').textContent = playing ? '❚❚' : '▶';
  requestAnimationFrame(thLoop);
}
$('#bWatch').onclick = () => setTheater(true);
$('#thClose').onclick = e => { e.stopPropagation(); setTheater(false); };
$('#thPlay').onclick = e => { e.stopPropagation(); playing ? stop() : play(); thPoke(); };
$('#thScrub').oninput = e => { seek(+e.target.value / 1000 * total()); thPoke(); };
$('#theater').addEventListener('pointermove', thPoke);
let thDown = null;
$('#theater').addEventListener('pointerdown', e => { thPoke(); thDown = { x: e.clientX, y: e.clientY }; });
$('#theater').addEventListener('pointerup', e => { if (thDown && e.target.id === 'thStage' && Math.hypot(e.clientX - thDown.x, e.clientY - thDown.y) < 10) playing ? stop() : play(); thDown = null; });
new ResizeObserver(() => theaterOn && sizeTheater()).observe($('#thStage'));
addEventListener('orientationchange', () => setTimeout(() => theaterOn && sizeTheater(), 300));
document.addEventListener('fullscreenchange', () => { if (theaterOn) requestAnimationFrame(sizeTheater); });
addEventListener('keydown', e => {
  const t = e.target; if (t.tagName === 'INPUT' && t.id !== 'thScrub' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'v' || e.key === 'V') { e.preventDefault(); setTheater(!theaterOn); }
  else if (theaterOn && e.key === 'Escape') { e.stopImmediatePropagation(); setTheater(false); }
}, true);

/* ================= pull-down bar: drag to grow the preview, pull all the way for a big preview (timeline below), tap for full screen ================= */
$('#views').insertAdjacentHTML('afterend', '<div id="pullBar" title="Drag down for a bigger preview — pull all the way for a big preview with the timeline below; tap for full screen"><i></i><span>pull down for full screen</span></div>');
const mobileL = () => matchMedia('(max-width: 820px)').matches;
(() => {
  const st = localStorage.getItem('pcam.pull');
  if (st) { const v = JSON.parse(st); if (v.tlh) document.documentElement.style.setProperty('--tlh', v.tlh + 'px'); if (v.pvH) document.documentElement.style.setProperty('--pvH', v.pvH + 'px'); }
})();
/* big preview: the edited draft fills the screen and the timeline sits underneath — scroll (or ▾ Timeline) to reach it */
let bigPv = false;
const pullLabel = () => mobileL() ? (bigPv ? 'drag up to shrink · tap: full screen' : 'pull down for a big preview') : bigPv ? 'drag up to shrink · tap for full screen · scroll down for the timeline' : 'pull down for a big preview · tap for full screen';
function bigFitH() { // phone: preview height that fills the screen above the play controls
  const hd = $('header').offsetHeight, rest = $('#pullBar').offsetHeight + $('#transport').offsetHeight;
  return Math.max(200, Math.round(innerHeight - hd - rest - 2));
}
function setBig(on, quiet) {
  bigPv = !!on; document.body.classList.toggle('bigPv', bigPv); document.documentElement.classList.toggle('bigPv', bigPv);
  const root = document.documentElement;
  if (bigPv && mobileL()) root.style.setProperty('--pvH', bigFitH() + 'px');
  $('#pullBar span').textContent = pullLabel();
  const v = JSON.parse(localStorage.getItem('pcam.pull') || '{}'); v.big = bigPv; localStorage.setItem('pcam.pull', JSON.stringify(v));
  if (!bigPv) scrollTo({ top: 0 });
  requestAnimationFrame(() => { fitPreview(); renderTimeline(); tlJumpUpd(); });
  if (!quiet) status(bigPv ? 'Big preview — scroll down (or tap ▾ Timeline) for the timeline. Drag the bar up to shrink it.' : 'Normal layout.');
}
document.body.insertAdjacentHTML('beforeend', '<button id="tlJump" title="Jump to the timeline">▾ Timeline</button>');
const tlVisible = () => { const r = $('#timeline').getBoundingClientRect(); return r.top < innerHeight - 60; };
function tlJumpUpd() { const b = $('#tlJump'); if (!bigPv || theaterOn) { b.style.display = 'none'; return; } b.style.display = ''; b.textContent = tlVisible() ? '▴ Preview' : '▾ Timeline'; }
$('#tlJump').onclick = () => { if (tlVisible()) scrollTo({ top: 0, behavior: 'smooth' }); else { const r = $('#timeline').getBoundingClientRect(); scrollTo({ top: scrollY + r.bottom - innerHeight, behavior: 'smooth' }); } };
let tlJumpRaf = 0; addEventListener('scroll', () => { if (!tlJumpRaf) tlJumpRaf = requestAnimationFrame(() => { tlJumpRaf = 0; tlJumpUpd(); }); }, { passive: true });
addEventListener('resize', () => { if (bigPv && mobileL()) document.documentElement.style.setProperty('--pvH', bigFitH() + 'px'); tlJumpUpd(); });
$('#pullBar span').textContent = pullLabel();
$('#pullBar').addEventListener('pointerdown', e => {
  e.preventDefault(); const bar = $('#pullBar'), lab = bar.querySelector('span'), y0 = e.clientY, root = document.documentElement;
  const mob = mobileL(), tl0 = $('#timeline').offsetHeight, st0 = $('#views').offsetHeight, top0 = $('#views').getBoundingClientRect().top;
  const wasBig = bigPv;
  let moved = false, armed = false, val = null;
  bar.setPointerCapture(e.pointerId); bar.classList.add('drag');
  const mv = ev => {
    const dy = ev.clientY - y0; if (Math.abs(dy) > 6) moved = true; if (!moved) return;
    if (wasBig) { armed = dy < -30; lab.textContent = armed ? 'release to shrink the preview' : pullLabel(); bar.classList.toggle('armed', armed); return; }
    if (mob) {
      const max = innerHeight - Math.max(0, top0) - 40; val = Math.round(clamp(st0 + dy, 160, max)); armed = st0 + dy > max - 10 || ev.clientY > innerHeight - 50;
      root.style.setProperty('--pvH', val + 'px');
    } else {
      const min = 70; val = Math.round(clamp(tl0 - dy, min, innerHeight * .6)); armed = tl0 - dy < min + 10;
      root.style.setProperty('--tlh', val + 'px');
    }
    bar.classList.toggle('armed', armed); lab.textContent = armed ? 'release for a big preview (timeline below)' : pullLabel();
    fitPreview();
  };
  const up = () => {
    bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up);
    bar.classList.remove('drag', 'armed');
    const v = JSON.parse(localStorage.getItem('pcam.pull') || '{}');
    if (!moved) setTheater(true);
    else if (wasBig) { if (armed) { if (mob) root.style.setProperty('--pvH', (v.pvH || Math.round(innerHeight * .48)) + 'px'); setBig(false); } }
    else if (armed) { root.style.setProperty(mob ? '--pvH' : '--tlh', (mob ? (v.pvH || st0) : (v.tlh || tl0)) + 'px'); setBig(true); } // the timeline keeps its size, underneath
    else if (val != null) { v[mob ? 'pvH' : 'tlh'] = val; localStorage.setItem('pcam.pull', JSON.stringify(v)); }
    lab.textContent = pullLabel();
    requestAnimationFrame(() => { fitPreview(); renderTimeline(); });
  };
  bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
});
$('#pullBar').addEventListener('dblclick', () => { const r = document.documentElement.style; r.removeProperty('--tlh'); r.removeProperty('--pvH'); localStorage.removeItem('pcam.pull'); if (bigPv) setBig(false, true); fitPreview(); renderTimeline(); });
if (JSON.parse(localStorage.getItem('pcam.pull') || '{}').big) setBig(true, true); else tlJumpUpd();
CMDS.unshift([/^(big|bigger|large) preview$/, () => { setBig(true, true); return 'Big preview on — scroll down for the timeline.'; }], [/^(normal|small|smaller) (preview|layout)$/, () => { setBig(false, true); return 'Normal layout.'; }]);
// in the full-screen viewer, swipe down to go back
let thSw = null;
$('#theater').addEventListener('touchstart', e => { thSw = e.touches.length === 1 && e.target.closest('#thStage') ? { y: e.touches[0].clientY, x: e.touches[0].clientX } : null; }, { passive: true });
$('#theater').addEventListener('touchend', e => {
  if (!thSw) return; const t = e.changedTouches[0], dy = t.clientY - thSw.y, dx = Math.abs(t.clientX - thSw.x); thSw = null;
  if (dy > 90 && dx < dy * .6) setTheater(false);
});
fitPreview();
