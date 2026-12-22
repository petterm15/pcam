/* PCAM — select several clips at once (tick boxes, Select all, Delete), on phone and computer.
   Works for the clips in your video (timeline + “In your video”) and for imported files (Clips). */
'use strict';

let selMode = false, binSel = null;   // binSel: Set of asset ids while picking imported files

/* ---------- clips in the video: the selection is sel + multi, so the timeline highlights them too ---------- */
const pickedIds = () => [sel, ...multi].filter(s => s && s.kind === 'clip' && S.clips.some(c => c.id === s.id)).map(s => s.id);
function setPicked(ids) {
  ids = [...new Set(ids)].filter(id => S.clips.some(c => c.id === id));
  sel = ids.length ? { kind: 'clip', id: ids[0] } : null; multi = ids.slice(1).map(id => ({ kind: 'clip', id }));
  renderTimeline(); renderInspector(); renderOrder(); selBarUpd();
}
function togglePick(id) { const ids = pickedIds(); const i = ids.indexOf(id); if (i >= 0) ids.splice(i, 1); else ids.push(id); setPicked(ids); }
function selectAllClips() {
  if (!S.clips.length) return 'No clips in your video yet.';
  selMode = true; setPicked(S.clips.map(c => c.id));
  return `All ${S.clips.length} clips selected — 🗑 Delete removes them (Undo brings them back).`;
}
function startSelect(firstId) {
  selMode = true; stop();
  setPicked(firstId ? [...new Set([...pickedIds(), firstId])] : pickedIds());
  return 'Tap clips to select them — in the timeline or the “In your video” list.';
}
function endSelect() { selMode = false; document.body.classList.remove('selMode'); setPicked([]); }
function deletePicked() {
  const ids = pickedIds(); if (!ids.length) return 'Nothing selected — tap clips to select them.';
  snap(true); S.clips = S.clips.filter(c => !ids.includes(c.id));
  sel = null; multi = []; selMode = false; renderAll(); save(); selBarUpd();
  return `Deleted ${ids.length} clip${ids.length > 1 ? 's' : ''} (Undo brings ${ids.length > 1 ? 'them' : 'it'} back).`;
}

/* the bar over the timeline */
$('#tlbar').insertAdjacentHTML('beforebegin', '<div id="selBar"></div>');
$('#bDel').insertAdjacentHTML('afterend', '<button class="small" id="bSelect" title="Select several clips (Ctrl/⌘+A selects all)">☑ Select</button>');
$('#bSelect').onclick = () => status(selMode ? (endSelect(), 'Select off.') : startSelect());
function selBarUpd() {
  const b = $('#selBar'), n = pickedIds().length;
  const show = selMode || n > 1;
  document.body.classList.toggle('selMode', selMode);
  const bs = $('#bSelect'); if (bs) bs.classList.toggle('on', selMode);
  if (!show) { b.style.display = 'none'; return; }
  b.style.display = 'flex';
  const all = n === S.clips.length && n > 0;
  b.innerHTML = `<span class="sb"><b>${n}</b> of ${S.clips.length} clip${S.clips.length === 1 ? '' : 's'} selected<span class="hint"> — tap clips to add or remove</span></span>
    <button class="small" id="sbAll">${all ? 'Select none' : 'Select all'}</button>
    <button class="small danger" id="sbDel" ${n ? '' : 'disabled'}>🗑 Delete${n ? ' ' + n : ''}</button>
    <button class="small" id="sbX">✕ Done</button>`;
  $('#sbAll').onclick = () => all ? setPicked([]) : status(selectAllClips());
  $('#sbDel').onclick = () => status(deletePicked());
  $('#sbX').onclick = endSelect;
}
// keep the bar right after anything changes the selection (shift-click, Escape, delete…)
const _rtSel = renderTimeline;
renderTimeline = function () { _rtSel.apply(this, arguments); if ($('#selBar')) selBarUpd(); };

// in Select mode a tap on a timeline clip adds / removes it (a drag still scrolls)
let spDown = null;
const tlsEl = $('#tlscroll');
tlsEl.addEventListener('pointerdown', e => {
  spDown = null;
  if (!selMode || e.button !== 0) return;
  const b = e.target.closest('.blk.clip'); if (!b || e.target.closest('.h,.fadeH,.kfDot')) return;
  e.stopPropagation(); spDown = [e.clientX, e.clientY, b.dataset.id];
}, true);
tlsEl.addEventListener('pointerup', e => {
  if (!spDown) return; const [x, y, id] = spDown; spDown = null;
  if (Math.hypot(e.clientX - x, e.clientY - y) > 8) return;
  e.stopPropagation(); togglePick(id);
}, true);
tlsEl.addEventListener('contextmenu', e => { if (selMode && e.target.closest('.blk.clip')) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

/* “In your video” list: tick boxes in Select mode */
$('#orderHead').insertAdjacentHTML('beforeend', '<button class="small ordSel" id="ordSel">Select</button>');
$('#ordSel').onclick = e => { e.stopPropagation(); status(selMode ? (endSelect(), 'Select off.') : startSelect()); };
const _roSel = renderOrder;
renderOrder = function () {
  _roSel();
  const ids = pickedIds(), ob = $('#ordSel'); if (ob) { ob.textContent = selMode ? 'Done' : 'Select'; ob.classList.toggle('on', selMode); }
  document.querySelectorAll('#order .ordRow').forEach(r => {
    const id = r.dataset.id, on = ids.includes(id);
    r.classList.toggle('on', on);
    if (!selMode) return;
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.className = 'ordCb'; cb.checked = on; cb.tabIndex = -1;
    r.prepend(cb);
    r.onclick = e => { e.preventDefault(); togglePick(id); };
  });
  if (selMode) { const all = document.createElement('div'); all.className = 'ordAll'; all.innerHTML = `<button class="small" id="ordAllB">${ids.length === S.clips.length && ids.length ? 'Select none' : 'Select all'}</button><button class="small danger" id="ordDelB" ${ids.length ? '' : 'disabled'}>🗑 Delete ${ids.length || ''}</button>`; $('#order').prepend(all);
    $('#ordAllB').onclick = () => ids.length === S.clips.length ? setPicked([]) : status(selectAllClips());
    $('#ordDelB').onclick = () => status(deletePicked()); }
};

/* menus: “Select…” and “Select all clips” next to Delete */
const _cmSel = clipMenu;
clipMenu = function (c, btn) {
  _cmSel(c, btn);
  const m = $('#ctxMenu'), d = [...m.querySelectorAll('button')].find(b => b.classList.contains('danger'));
  const add = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = e => { e.stopPropagation(); m.style.display = 'none'; status(fn()); }; m.insertBefore(b, d || null); };
  add('☑ Select…', () => startSelect(c.id));
  add('☑ Select all clips', selectAllClips);
};
const _scSel = showCtx;
showCtx = function (x, y) {
  _scSel(x, y);
  if (!sel || sel.kind !== 'clip') return;
  const m = $('#ctxMenu'), d = [...m.querySelectorAll('button')].find(b => b.classList.contains('danger'));
  const n = pickedIds().length;
  if (n > 1 && d) d.textContent = `Delete ${n} clips`;
  const id = sel.id;
  for (const [label, fn] of [['☑ Select…', () => startSelect(id)], ['☑ Select all clips', selectAllClips]]) {
    const b = document.createElement('button'); b.textContent = label; b.onclick = () => { m.style.display = 'none'; status(fn()); }; m.insertBefore(b, d || null);
  }
};

/* keys: Ctrl/⌘+A selects every clip; Escape leaves Select */
addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input,textarea,select,[contenteditable]')) return;
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); status(selectAllClips()); }
  else if (e.key === 'Escape' && selMode) { endSelect(); }
});

/* ---------- imported files (the Clips list): pick several and delete them in one go ---------- */
$('#bin').insertAdjacentHTML('beforebegin', '<div id="binSelBar"></div>');
const _rbSel = renderBin;
renderBin = function () {
  _rbSel();
  const list = Object.values(assets), bar = $('#binSelBar');
  if (binSel) for (const id of [...binSel]) if (!assets[id]) binSel.delete(id);
  bar.style.display = list.length > 1 || binSel ? 'flex' : 'none';
  if (!binSel) { bar.innerHTML = '<button class="small" id="bsOn" title="Pick several imported files to delete">☑ Select files</button>'; $('#bsOn').onclick = () => { binSel = new Set(); renderBin(); status('Tap files to select them.'); }; return; }
  const n = binSel.size, all = n === list.length && n > 0;
  bar.innerHTML = `<span class="hint"><b>${n}</b> selected</span><button class="small" id="bsAll">${all ? 'None' : 'All'}</button><button class="small danger" id="bsDel" ${n ? '' : 'disabled'}>🗑 Delete${n ? ' ' + n : ''}</button><button class="small" id="bsX">Done</button>`;
  $('#bsAll').onclick = () => { binSel = new Set(all ? [] : list.map(a => a.id)); renderBin(); };
  $('#bsDel').onclick = () => deleteAssets([...binSel].map(id => assets[id]).filter(Boolean));
  $('#bsX').onclick = () => { binSel = null; renderBin(); };
  $('#bin').querySelectorAll('.asset').forEach((d, i) => {
    const a = list[i]; if (!a) return;
    const on = binSel.has(a.id); d.classList.add('picking'); d.classList.toggle('picked', on);
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.className = 'ordCb'; cb.checked = on; cb.tabIndex = -1; d.prepend(cb);
    d.onclick = e => { e.preventDefault(); e.stopPropagation(); on ? binSel.delete(a.id) : binSel.add(a.id); renderBin(); };
  });
};
async function deleteAssets(list) {
  if (!list.length) return;
  const ids = new Set(list.map(a => a.id));
  const uses = S.clips.filter(c => ids.has(c.asset)).length + S.audio.filter(x => ids.has(x.asset)).length + S.layers.filter(y => ids.has(y.asset)).length;
  if (!confirm(`Delete ${list.length} file${list.length > 1 ? 's' : ''}?` + (uses ? `\n\n${uses} clip${uses > 1 ? 's' : ''} in your video use${uses > 1 ? '' : 's'} them and will be removed too.` : '') + '\n\nUndo brings the edit back; the files can be re-imported later.')) return;
  snap(true);
  S.clips = S.clips.filter(c => !ids.has(c.asset)); S.audio = S.audio.filter(x => !ids.has(x.asset)); S.layers = S.layers.filter(y => !ids.has(y.asset));
  for (const a of list) {
    if (S.names) delete S.names[a.id];
    if (a.el && a.el.pause) a.el.pause();
    if (a.url) setTimeout(() => URL.revokeObjectURL(a.url), 1000);
    delete assets[a.id];
    try { await mReq('readwrite', s => s.delete(a.id)); } catch (e) { }
  }
  sel = null; multi = []; binSel = null; renderAll(); save();
  status(`Deleted ${list.length} file${list.length > 1 ? 's' : ''}.`);
}

CMDS.unshift(
  [/^(select|highlight) (all|every)( the)?( clips?)?$/, selectAllClips],
  [/^(delete|remove) (all|every)( the)? clips?$/, () => { selectAllClips(); return deletePicked(); }],
  [/^(delete|remove) (the )?selected( clips?)?$/, deletePicked],
  [/^select( clips)?$/, () => startSelect()],
);
selBarUpd();
