/* PCAM — Copy edits / Paste edits, clip by clip (like the Photos app).
   Copy from one clip, then tap clips to paste, paste to all, or pick which edits to bring over. */

const EDIT_GROUPS = [
  ['look', 'Look & colour', ['look', 'bright', 'contrast', 'sat', 'temp', 'tint', 'hue', 'fade', 'grade', 'lut', 'lutMix']],
  ['frame', 'Framing (fill, zoom, pan, rotate, flip)', ['fit', 'zoom', 'zoomEnd', 'panX', 'panY', 'kenburns', 'rotate', 'flipX', 'flipY']],
  ['fx', 'Effects (blur, RGB split, shake)', ['blurAmt', 'rgb', 'shake']],
  ['trans', 'Transitions in / out', ['transition', 'outro']],
  ['sound', 'Sound (volume, mute, EQ, voice)', ['volume', 'mute', ...(typeof AFX_KEYS !== 'undefined' ? AFX_KEYS : [])]],
  ['speed', 'Speed (changes the clip length)', ['speed', 'ramp']],
  ['kf', 'Keyframe animations', ['kf']],
];
const editGroup = k => (EDIT_GROUPS.find(g => g[2].includes(k)) || ['fx'])[0];
let editPick = Object.assign({ look: true, frame: true, fx: true, trans: true, sound: true, speed: false, kf: true }, JSON.parse(localStorage.getItem('pcam.editPick') || '{}'));
let editsFrom = null, tapPaste = false;
const CLIP_DEFAULTS = newClip({ id: '', duration: 1 });

function copyEdits(c) {
  if (!c) return 'Select a clip first.';
  clipAttrs = {}; ATTR_KEYS.forEach(k => { if (c[k] !== undefined) clipAttrs[k] = JSON.parse(JSON.stringify(c[k])); });
  editsFrom = itemName(c); tapPaste = true; editsBarUpd(); renderOrder();
  return `Edits copied from “${editsFrom}”. Tap clips to paste them, or Paste to all.`;
}
// Paste the chosen groups. Edits the source clip doesn't have are reset, so the clip ends up looking the same
function pasteEdits(targets) {
  targets = targets.filter(Boolean); if (!clipAttrs) return 'Copy edits from a clip first (⋯ → Copy edits).';
  if (!targets.length) return 'Select a clip to paste onto.';
  snap(true);
  const keys = ATTR_KEYS.filter(k => editPick[editGroup(k)]);
  for (const t of targets) {
    for (const k of keys) {
      if (k in clipAttrs) t[k] = JSON.parse(JSON.stringify(clipAttrs[k]));
      else if (k in CLIP_DEFAULTS) t[k] = CLIP_DEFAULTS[k]; else delete t[k];
    }
    if (t.freeze) { t.speed = 1; delete t.ramp; }
  }
  renderAll(); save();
  return `Pasted edits to ${targets.length === 1 ? `“${itemName(targets[0])}”` : targets.length + ' clips'}.`;
}
const selClips = () => [sel, ...multi].filter(s => s && s.kind === 'clip').map(s => S.clips.find(c => c.id === s.id)).filter(Boolean);
pasteAttrs = function () { status(pasteEdits(selClips())); };   // Ctrl/⌘+Shift+V
function clearEdits() { clipAttrs = null; editsFrom = null; tapPaste = false; editsBarUpd(); renderOrder(); renderInspector(); }

/* the bar over the timeline while edits are copied */
$('#tlbar').insertAdjacentHTML('afterend', '<div id="editsBar"></div>');
function editsBarUpd() {
  const b = $('#editsBar'); if (!clipAttrs) { b.style.display = 'none'; document.body.classList.remove('tapPaste'); return; }
  const on = EDIT_GROUPS.filter(g => editPick[g[0]]).map(g => g[1].split(' (')[0]);
  b.style.display = 'flex'; document.body.classList.toggle('tapPaste', tapPaste);
  b.innerHTML = `<span class="eb">📋 Edits from <b>${esc(editsFrom || 'a clip')}</b> <span class="hint">${esc(on.join(', ') || 'nothing chosen')}</span></span>
    <button class="small ${tapPaste ? 'on' : ''}" id="ebTap" title="While on, tapping a clip in the timeline pastes the edits onto it">☝ Tap clips to paste</button>
    <button class="small" id="ebSel">Paste to selected</button><button class="small" id="ebAll">Paste to all clips</button>
    <button class="small" id="ebPick">Choose edits…</button><button class="small" id="ebX" title="Done">✕ Done</button>`;
  $('#ebTap').onclick = () => { tapPaste = !tapPaste; editsBarUpd(); status(tapPaste ? 'Tap any clip in the timeline to paste the edits onto it.' : 'Tap-to-paste off — tapping selects clips again.'); };
  $('#ebSel').onclick = () => status(pasteEdits(selClips()));
  $('#ebAll').onclick = () => status(pasteEdits(S.clips.slice()));
  $('#ebPick').onclick = e => pickEdits(e.currentTarget);
  $('#ebX').onclick = () => { clearEdits(); status('Done pasting edits.'); };
}
function pickEdits(anchor) {
  const m = $('#ctxMenu'), r = anchor.getBoundingClientRect();
  m.innerHTML = `<div class="epick"><b>Paste these edits</b>${EDIT_GROUPS.map(([k, l]) => `<label><input type="checkbox" data-eg="${k}" ${editPick[k] ? 'checked' : ''}> ${l}</label>`).join('')}<button class="small" id="epOk">OK</button></div>`;
  m.style.display = 'flex'; const mr = m.getBoundingClientRect();
  m.style.left = clamp(r.left, 6, innerWidth - mr.width - 6) + 'px'; m.style.top = clamp(r.top - mr.height - 6, 6, innerHeight - mr.height - 6) + 'px';
  m.querySelectorAll('[data-eg]').forEach(i => i.onchange = () => { editPick[i.dataset.eg] = i.checked; localStorage.setItem('pcam.editPick', JSON.stringify(editPick)); editsBarUpd(); });
  $('#epOk').onclick = () => { m.style.display = 'none'; };
}
// tap-to-paste: a tap (not a drag) on a clip block pastes onto it
let tpDown = null;
$('#tlscroll').addEventListener('pointerdown', e => { tpDown = clipAttrs && tapPaste && e.button === 0 ? [e.clientX, e.clientY] : null; }, true);
$('#tlscroll').addEventListener('pointerup', e => {
  if (!clipAttrs || !tapPaste || !tpDown || Math.hypot(e.clientX - tpDown[0], e.clientY - tpDown[1]) > 8) return;
  tpDown = null;
  const el = document.elementFromPoint(e.clientX, e.clientY), b = el && el.closest('.blk.clip'); if (!b) return;
  const c = S.clips.find(x => x.id === b.dataset.id); if (!c) return;
  setTimeout(() => {   // after the block's own tap (select) has finished
    status(pasteEdits([c]));
    const nb = document.querySelector(`#tlscroll .blk.clip[data-id="${c.id}"]`); if (nb) { nb.classList.add('pasted'); setTimeout(() => nb.classList.remove('pasted'), 600); }
  }, 0);
}, true);

/* buttons everywhere a clip has a menu */
const _riEd = renderInspector;
renderInspector = function () {
  _riEd();
  const ca = $('#copyA'), pa = $('#pasteA'); if (!ca) return;
  const o = findSel(); if (!o || !sel || sel.kind !== 'clip') return;
  ca.textContent = '📋 Copy edits'; ca.title = 'Copy this clip’s look, colour, framing and effects (Ctrl/⌘+Shift+C)';
  ca.onclick = () => status(copyEdits(o));
  pa.textContent = 'Paste edits'; pa.title = 'Paste copied edits onto this clip (Ctrl/⌘+Shift+V)'; pa.disabled = !clipAttrs;
  pa.onclick = () => status(pasteEdits(selClips()));
};
const _showCtxEd = showCtx;
showCtx = function (x, y) {
  _showCtxEd(x, y);
  const o = findSel(); if (!o || !sel || sel.kind !== 'clip') return;
  $('#ctxMenu').querySelectorAll('button').forEach(b => {
    if (b.textContent === 'Copy attributes') { b.textContent = '📋 Copy edits'; b.onclick = () => { $('#ctxMenu').style.display = 'none'; status(copyEdits(o)); }; }
    if (b.textContent === 'Paste attributes') { b.textContent = 'Paste edits'; b.disabled = !clipAttrs; b.onclick = () => { $('#ctxMenu').style.display = 'none'; status(pasteEdits(selClips().length ? selClips() : [o])); }; }
  });
};
const _clipMenuEd = clipMenu;
clipMenu = function (c, btn) {
  _clipMenuEd(c, btn);
  const m = $('#ctxMenu'), del = [...m.querySelectorAll('button')].find(b => b.classList.contains('danger'));
  const add = (label, fn, dis) => { const b = document.createElement('button'); b.textContent = label; b.disabled = !!dis; b.onclick = e => { e.stopPropagation(); m.style.display = 'none'; status(fn()); }; m.insertBefore(b, del || null); };
  add('📋 Copy edits', () => copyEdits(c));
  add('Paste edits', () => pasteEdits([c]), !clipAttrs);
};
// “In your video” list: a Paste button on every row while edits are copied
const _roEd = renderOrder;
renderOrder = function () {
  _roEd();
  if (!clipAttrs) return;
  document.querySelectorAll('#order .ordRow').forEach(r => {
    const c = S.clips.find(x => x.id === r.dataset.id); if (!c) return;
    const b = document.createElement('button'); b.className = 'small epaste'; b.textContent = 'Paste'; b.title = 'Paste the copied edits onto this clip';
    b.onclick = e => { e.stopPropagation(); status(pasteEdits([c])); };
    r.insertBefore(b, r.querySelector('.dots'));
  });
};
addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.key.toLowerCase() !== 'c') return;
  if (e.target.closest && e.target.closest('input,textarea,[contenteditable]')) return;
  const o = sel && sel.kind === 'clip' && findSel(); if (!o) return;
  e.preventDefault(); status(copyEdits(o));
});
CMDS.unshift(
  [/^copy (the )?(edits|attributes|look)$/, () => copyEdits(sel && sel.kind === 'clip' ? findSel() : null)],
  [/^paste (the )?(edits|attributes|look)( to| on)? (all|every)( clips?)?$/, () => pasteEdits(S.clips.slice())],
  [/^paste (the )?(edits|attributes|look)$/, () => pasteEdits(selClips())],
);
editsBarUpd();
