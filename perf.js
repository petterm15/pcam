/* PCAM — keep phones smooth: the preview repaints only when something changes. */
'use strict';
// anything that edits, moves the playhead or changes the screen asks for one repaint
for (const n of ['save', 'renderAll', 'renderTimeline', 'renderInspector', 'seek', 'syncMedia', 'afterLoad', 'resize', 'fitPreview', 'undo', 'redo']) {
  const f = window[n]; if (typeof f !== 'function') continue;
  window[n] = function () { needDraw = true; return f.apply(this, arguments); };
}
for (const ev of ['input', 'change', 'pointerdown', 'pointerup', 'keydown', 'wheel', 'resize', 'orientationchange'])
  addEventListener(ev, markDraw, { capture: true, passive: true });
addEventListener('pointermove', e => { if (e.buttons) needDraw = true; }, { capture: true, passive: true });
document.addEventListener('visibilitychange', markDraw);
if (document.fonts) document.fonts.addEventListener('loadingdone', markDraw);
// media finishing a seek or loading a frame
document.addEventListener('seeked', markDraw, true); document.addEventListener('loadeddata', markDraw, true);
// phone: the preview takes over vertical drags only while you're editing something on it (a text/layer is selected, or it's zoomed in)
const pvEditUpd = () => document.body.classList.toggle('pvEdit', !!(sel && (sel.kind === 'text' || sel.kind === 'layer')) || (typeof vz !== 'undefined' && vz > 1));
for (const n of ['renderInspector', 'renderAll', 'applyZoom']) { const f = window[n]; if (typeof f === 'function') window[n] = function () { const r = f.apply(this, arguments); pvEditUpd(); return r; }; }
