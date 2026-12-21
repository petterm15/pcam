/* PCAM — import from camera roll / files / camera, extract audio from clips, snap text & audio to clip ends. */
'use strict';

/* ================= import: camera roll, files, record ================= */
document.body.insertAdjacentHTML('beforeend', `<div id="impMenu">
  <button data-src="roll">🖼 Camera roll<small>Photos &amp; videos from your Photos app</small></button>
  <button data-src="files">📁 Files<small>iCloud Drive, Downloads, Google Drive, audio files…</small></button>
  <button data-src="cam">🎥 Record a video<small>Opens the camera</small></button>
</div>
<input type="file" id="fileRoll" multiple accept="image/*,video/*" class="fileIn">
<input type="file" id="fileAny" multiple class="fileIn">
<input type="file" id="fileCam" accept="video/*" capture="environment" class="fileIn">`);
const coarse = () => matchMedia('(pointer:coarse)').matches;
function openImport(anchor) {
  if (!coarse()) return $('#file').click(); // desktop: one dialog does it all
  const m = $('#impMenu'), r = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: 10, bottom: 60, top: 60 };
  m.classList.add('on');
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = clamp(r.left, 8, innerWidth - w - 8) + 'px';
  m.style.top = (r.bottom + h + 8 < innerHeight ? r.bottom + 6 : Math.max(8, r.top - h - 6)) + 'px';
}
const closeImport = () => $('#impMenu').classList.remove('on');
$('#impMenu').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; closeImport();
  ({ roll: $('#fileRoll'), files: $('#fileAny'), cam: $('#fileCam') })[b.dataset.src].click();
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('#impMenu') && !e.target.closest('#bImport,#drop,#fsImport')) closeImport(); });
['fileRoll', 'fileAny', 'fileCam'].forEach(id => $('#' + id).onchange = e => { const fs = [...e.target.files]; if (fs.length) status(`Opening ${fs.length} file${fs.length > 1 ? 's' : ''}…`); addFiles(fs); e.target.value = ''; });
$('#bImport').onclick = e => openImport(e.currentTarget);
$('#drop').onclick = e => openImport(e.currentTarget);
$('#fsImport').onclick = e => openImport(e.currentTarget);

/* ================= extract audio ================= */
// Put a clip's sound on the audio track, lined up to the exact same moment, and mute the clip.
function extractAudio(c) {
  c = c || (sel && sel.kind === 'clip' && findSel()); if (!c) return 'Select a clip first.';
  const a = assets[c.asset];
  if (!a || a.type !== 'video') return 'Only video clips have sound to extract.';
  if (c.freeze) return 'A freeze frame has no sound.';
  if (c.reverse) return 'Reversed clips play their sound backwards — extract before reversing.';
  if ((c.speed || 1) !== 1 || (typeof isRamp === 'function' && isRamp(c))) return 'Set the clip to 1× speed first — extracted audio plays at normal speed.';
  snap(true); layout();
  const x = { ...newAud(a, c._s), in: c.in, out: c.out, volume: c.volume ?? 1, fromClip: c.id };
  S.audio.push(x); c.mute = true;
  getPeaks(a); sel = { kind: 'aud', id: x.id };
  renderAll(); save(); syncMedia(true);
  return `Audio extracted to the audio track (${(c.out - c.in).toFixed(1)}s, perfectly lined up). The clip is muted — move, trim or delete the audio on its own.`;
}
// Use only the sound of any imported video (e.g. the audio of one clip under another).
function audioFromAsset(a, at = T) {
  if (!a || a.missing) return 'Re-import that file first.';
  snap(true); const x = newAud(a, at); S.audio.push(x); getPeaks(a); sel = { kind: 'aud', id: x.id };
  renderAll(); save();
  return `Added the sound of ${a.name} at ${fmt(at)}.`;
}
const _rbMedia = renderBin;
renderBin = function () {
  _rbMedia();
  const list = Object.values(assets), els = $('#bin').querySelectorAll('.asset');
  els.forEach((d, i) => {
    const a = list[i]; if (!a || a.type !== 'video' || a.missing) return;
    const b = document.createElement('button'); b.className = 'small'; b.textContent = '♪ Audio'; b.title = 'Add only the sound of this video at the playhead';
    b.style.marginLeft = 'auto';
    b.onclick = e => { e.stopPropagation(); status(audioFromAsset(a)); };
    d.appendChild(b);
  });
};

/* ================= snap text / audio / layers to the clip ================= */
function clipUnder(t) { layout(); return S.clips.find(c => t >= c._s - 1e-3 && t < c._e - 1e-3) || S.clips[S.clips.length - 1]; }
function setSpan(o, kind, start, end) {
  if (kind === 'aud') {
    const a = assets[o.asset], len = end - start, max = a && a.duration ? a.duration - o.in : len;
    o.start = start; o.out = o.in + Math.min(len, max);
    return len > max + 1e-3 ? ` (the sound file ends ${(len - max).toFixed(1)}s early)` : '';
  }
  o.start = start; o.end = end; return '';
}
function fitToClip(mode, o, kind) {
  if (!o) { o = findSel(); kind = sel && sel.kind; }
  if (!o || !['text', 'aud', 'layer'].includes(kind)) return 'Select a text, audio or layer first.';
  if (!S.clips.length) return 'Add a clip first.';
  const c = clipUnder(o.start), end = mode === 'video' ? layout() : c._e;
  const start = mode === 'match' ? c._s : o.start;
  if (end - start < .05) return 'It already starts at the end of that clip.';
  snap(true); const note = setSpan(o, kind, start, end);
  renderTimeline(); renderInspector(); draw(); save();
  return (mode === 'match' ? `Now covers the whole clip (${fmt(start)}–${fmt(end)})` : mode === 'video' ? `Now runs to the end of the video (${fmt(end)})` : `Now ends with the clip at ${fmt(end)}`) + note + '.';
}
const _riMedia = renderInspector;
renderInspector = function () {
  _riMedia();
  const o = findSel(); if (!o) return;
  const el = $('#inspector'), h = el.querySelector('h3');
  if (sel.kind === 'clip') {
    const a = assets[o.asset];
    if (a && a.type === 'video' && !o.freeze) {
      h.insertAdjacentHTML('afterend', `<div class="row"><button class="small" id="bExtract" title="Moves this clip's sound to the audio track, in sync">♪ Extract audio</button></div>`);
      $('#bExtract').onclick = () => status(extractAudio(o));
    }
  } else if (['text', 'aud', 'layer'].includes(sel.kind)) {
    h.insertAdjacentHTML('afterend', `<div class="row" style="flex-wrap:wrap"><button class="small" id="bToEnd" title="Make it end exactly when the clip ends">⇥ To clip end</button><button class="small" id="bMatch" title="Start and end exactly with the clip">⇤⇥ Match clip</button><button class="small" id="bToVid" title="Run until the end of the whole video">⇥ To video end</button></div>`);
    $('#bToEnd').onclick = () => status(fitToClip('end'));
    $('#bMatch').onclick = () => status(fitToClip('match'));
    $('#bToVid').onclick = () => status(fitToClip('video'));
  }
};

CMDS.unshift(
  [/^(extract|detach|separate|split out|pull) (the )?(audio|sound)( from (this|the) clip)?$/, () => extractAudio()],
  [/^(make |set )?(it |this |the (text|audio|caption|layer) )?(go |run |last |extend )?(to|until|till) (the )?(end of (the )?clip|clip end)$/, () => fitToClip('end')],
  [/^(match|fit|sync) (it |this )?(to )?(the )?clip$/, () => fitToClip('match')],
  [/^(make |set )?(it |this )?(go |run |last |extend )?(to|until|till) (the )?(end of (the )?video|video end|the end)$/, () => fitToClip('video')],
  [/^import( from)? (camera roll|photos?|gallery)$/, () => { $('#fileRoll').click(); return 'Pick from your camera roll.'; }],
  [/^import( from)? files?$/, () => { $('#fileAny').click(); return 'Pick from Files.'; }],
);

/* ================= rename clips, audio and imported files ================= */
function renameItem(o, name) {
  o = o || findSel(); if (!o || !('asset' in o)) return 'Select a clip or audio first.';
  if (name == null) { name = prompt('Name:', itemName(o)); if (name == null) return; }
  snap(true); name = name.trim();
  if (name && name !== assetName(assets[o.asset])) o.name = name; else delete o.name;
  renderTimeline(); renderInspector(); save();
  return o.name ? `Renamed to “${o.name}”.` : 'Name reset to the file name.';
}
function renameAsset(a, name) {
  if (name == null) { name = prompt('Name for this file (everywhere it is used):', assetName(a)); if (name == null) return; }
  snap(true); S.names = S.names || {}; name = name.trim();
  if (name && name !== a.name) S.names[a.id] = name; else delete S.names[a.id];
  renderAll(); save();
  return `Renamed to “${assetName(a)}”.`;
}
const _riName = renderInspector;
renderInspector = function () {
  _riName();
  const o = findSel(); if (!o || !sel || (sel.kind !== 'clip' && sel.kind !== 'aud')) return;
  const h = $('#inspector h3');
  h.insertAdjacentHTML('afterend', `<div class="row"><label>Name</label><input type="text" id="itemName" placeholder="${esc(assetName(assets[o.asset]))}" value="${esc(o.name || '')}" enterkeyhint="done"></div>`);
  const inp = $('#itemName');
  inp.onchange = () => { const m = renameItem(o, inp.value); if (m) status(m); };
  inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); };
};
const _rbName = renderBin;
renderBin = function () {
  _rbName();
  const list = Object.values(assets);
  $('#bin').querySelectorAll('.asset').forEach((d, i) => {
    const a = list[i]; if (!a) return;
    const b = document.createElement('button'); b.className = 'small'; b.textContent = '✎'; b.title = 'Rename';
    b.onclick = e => { e.stopPropagation(); const m = renameAsset(a); if (m) status(m); };
    const first = d.querySelector('button'); first ? d.insertBefore(b, first) : d.appendChild(b);
    if (!first) b.style.marginLeft = 'auto';
  });
};
CMDS.unshift([/^(rename|name|call) (this|it|the clip|the audio|clip|audio)( to| as)? (.+)$/, (m, txt, raw) => { const r = raw.replace(/[.!]+$/, '').match(/^(?:please |can you |could you )?(?:rename|name|call) (?:this|it|the clip|the audio|clip|audio)(?: to| as)? (.+)$/i); return renameItem(null, (r ? r[1] : m[4]).replace(/^["“']|["”']$/g, '')); }]);

/* ================= sync bars: tap the bar at either end to slide text / audio / layers onto the nearest cut ================= */
function cutPoints() { layout(); const p = new Set([0]); S.clips.forEach(c => { p.add(+c._s.toFixed(4)); p.add(+c._e.toFixed(4)); }); return [...p].sort((a, b) => a - b); }
function nearestCut(t) { let best = 0, bd = Infinity; for (const p of cutPoints()) { const d = Math.abs(p - t); if (d < bd) { bd = d; best = p; } } return best; }
function spanOf(o, kind) { return kind === 'aud' ? [o.start, o.start + audLen(o)] : [o.start, o.end]; }
function slideTo(o, kind, edge) {
  if (!S.clips.length) return 'Add a clip first.';
  const [s, e] = spanOf(o, kind), len = e - s;
  const cur = edge === 'start' ? s : e;
  // only cuts it can actually reach (an end can't sit before its own length)
  const cuts = cutPoints().filter(p => edge === 'start' || p >= len - 1e-3);
  if (!cuts.length) return 'It is longer than the video up to the first cut.';
  let target = cuts.reduce((b, p) => Math.abs(p - cur) < Math.abs(b - cur) ? p : b, cuts[0]);
  // already lined up there? jump to the next cut in that direction
  if (Math.abs(target - cur) < 1e-3) {
    const nxt = edge === 'start' ? [...cuts].reverse().find(p => p < cur - 1e-3) : cuts.find(p => p > cur + 1e-3);
    if (nxt == null) return edge === 'start' ? 'Already starts exactly on the first cut.' : 'Already ends exactly on the last cut.';
    target = nxt;
  }
  const ns = edge === 'start' ? target : target - len;
  snap(true);
  o.start = ns; if (kind !== 'aud') o.end = ns + len;
  renderTimeline(); renderInspector(); draw(); save();
  showGuide(target, true);
  return `${edge === 'start' ? 'Starts' : 'Ends'} exactly on the cut at ${fmt(target)}.`;
}
// guide line shown when something locks onto a cut
$('#tlinner').insertAdjacentHTML('beforeend', '<div id="snapGuide"></div>');
let guideT = 0, lastGuide = null;
function showGuide(t, flash) {
  const g = $('#snapGuide'); if (!g) return; g.style.left = t * pps + 'px'; g.classList.add('on');
  clearTimeout(guideT); if (flash) guideT = setTimeout(() => g.classList.remove('on'), 700);
}
const hideGuide = () => { const g = $('#snapGuide'); if (g) g.classList.remove('on'); lastGuide = null; };
addEventListener('pointerup', () => setTimeout(hideGuide, 250));
// stronger pull towards clip cuts (bigger on touch screens), with a guide line + tiny buzz when it locks on
const _snapMedia = snapTime;
snapTime = function (t, self) {
  let r = _snapMedia(t, self);
  if (!$('#snapOn') || !$('#snapOn').checked) return r;
  const reach = (coarse() ? 26 : 16) / pps, c = nearestCut(t);
  if (Math.abs(c - t) < reach && (Math.abs(r - t) < 1e-9 || Math.abs(r - t) > Math.abs(c - t))) r = c;
  if (cutPoints().some(p => Math.abs(p - r) < 1e-4)) {
    showGuide(r);
    if (lastGuide !== r) { lastGuide = r; if (navigator.vibrate) navigator.vibrate(8); }
  } else { const g = $('#snapGuide'); if (g) g.classList.remove('on'); lastGuide = null; }
  return r;
};
// the bars themselves, on the selected item
const _rtMedia = renderTimeline;
renderTimeline = function () {
  _rtMedia();
  if (!$('#snapGuide')) $('#tlinner').insertAdjacentHTML('beforeend', '<div id="snapGuide"></div>');
  const o = findSel(); if (!o || !sel || !['text', 'aud', 'layer'].includes(sel.kind)) return;
  const kind = sel.kind, b = document.querySelector('.blk.sel'); if (!b) return;
  const tr = b.parentNode, [s, e] = spanOf(o, kind);
  [['start', s], ['end', e]].forEach(([edge, t]) => {
    const onCut = cutPoints().some(p => Math.abs(p - t) < 1e-3);
    const bar = document.createElement('div'); bar.className = 'syncBar ' + edge + (onCut ? ' on' : '');
    bar.textContent = edge === 'start' ? '⇤' : '⇥';
    bar.title = edge === 'start' ? 'Slide so it starts exactly on the nearest cut (tap again for the one before)' : 'Slide so it ends exactly on the nearest cut (tap again for the next one)';
    bar.style.left = (edge === 'start' ? t * pps - 22 : t * pps + 2) + 'px';
    bar.onpointerdown = ev => ev.stopPropagation();
    bar.onclick = ev => { ev.stopPropagation(); status(slideTo(o, kind, edge)); };
    tr.appendChild(bar);
  });
};
CMDS.unshift(
  [/^(slide|snap|move|sync) (it |this )?(to )?(the )?(clip start|start of (the )?clip|cut)$/, () => { const o = findSel(); return o && sel ? slideTo(o, sel.kind, 'start') : 'Select a text or audio first.'; }],
  [/^(slide|snap|move|sync) (it |this )?(to )?(the )?(clip end|end of (the )?clip)$/, () => { const o = findSel(); return o && sel ? slideTo(o, sel.kind, 'end') : 'Select a text or audio first.'; }],
);
// hide the bars while an item is being dragged (they come back when you let go)
$('#tlscroll').addEventListener('pointerdown', e => { if (e.target.closest('.blk')) document.querySelectorAll('.syncBar').forEach(x => x.remove()); }, true);
CMDS.unshift(
  [/^(put|move|place|send) (the |this )?(layer|overlay|video|photo|image|it) (behind|under) (the )?(subject|person|me|them|him|her)$/, () => { const y = sel && sel.kind === 'layer' ? findSel() : S.layers[S.layers.length - 1]; if (!y) return 'Add an overlay first (⧉ Layers).'; snap(true); y.behind = true; loadSegmenter(); renderAll(); save(); return 'Overlay is now behind the person (AI cutout).'; }],
  [/^(put|move|bring) (the |this )?(layer|overlay|video|photo|image|it) (in front|on top|above|over)( of)?( the)?( subject| person| me| them)?$/, () => { const y = sel && sel.kind === 'layer' ? findSel() : S.layers[S.layers.length - 1]; if (!y) return 'Add an overlay first.'; snap(true); y.behind = false; renderAll(); save(); return 'Overlay is on top again.'; }],
);

/* ================= desktop: whole app full screen (no browser tabs / address bar); Esc leaves ================= */
document.querySelector('header .sp').insertAdjacentHTML('afterend', '<button id="bAppFs" title="Full screen — hides the browser tabs (Esc to leave)">⛶</button>');
const docFs = () => document.fullscreenElement || document.webkitFullscreenElement;
function appFullscreen(on) {
  const el = document.documentElement;
  if (on && !docFs()) {
    if (typeof fsByEdit !== 'undefined') fsByEdit = false; // ours, not the edit mode's
    const r = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen ? el.webkitRequestFullscreen() : null;
    if (!r && !el.webkitRequestFullscreen) return status('This browser can’t go full screen from a web page — try F11 (Windows) or Ctrl+Cmd+F (Mac).');
    if (r && r.catch) r.catch(() => status('Full screen was blocked by the browser — try F11 (Windows) or Ctrl+Cmd+F (Mac).'));
  } else if (!on && docFs()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
}
let leavingPage = false;
addEventListener('pagehide', () => leavingPage = true);
addEventListener('beforeunload', () => leavingPage = true);
const onFsChange = () => {
  const on = !!docFs();
  $('#bAppFs').textContent = on ? '✕ Exit full screen' : '⛶';
  $('#bAppFs').classList.toggle('acc', on);
  if (on) { localStorage.setItem('pcam.appFs', '1'); status('Full screen — press Esc to leave.'); }
  else if (!leavingPage) localStorage.removeItem('pcam.appFs');
  requestAnimationFrame(() => { fitPreview(); renderTimeline(); });
};
document.addEventListener('fullscreenchange', onFsChange);
document.addEventListener('webkitfullscreenchange', onFsChange);
$('#bAppFs').onclick = () => appFullscreen(!docFs());
// Shift+F also toggles it (F alone is freeze frame)
addEventListener('keydown', e => {
  const t = e.target; if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable) return;
  if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyF') { e.preventDefault(); e.stopImmediatePropagation(); appFullscreen(!docFs()); }
}, true);
// were you in full screen last time? browsers only allow it after a click, so the first click / key brings it back
if (!coarse() && localStorage.getItem('pcam.appFs')) {
  status('Click anywhere to go back to full screen (Esc to leave).');
  const back = e => {
    if (e.target && e.target.closest && e.target.closest('#bAppFs')) return; // the button does it itself
    removeEventListener('pointerdown', back, true); removeEventListener('keydown', back, true);
    if (e.type === 'keydown' && e.key === 'Escape') { localStorage.removeItem('pcam.appFs'); return; }
    if (!docFs()) appFullscreen(true);
  };
  addEventListener('pointerdown', back, true); addEventListener('keydown', back, true);
}

/* ================= desktop: show / hide the side panels, shorter header labels so nothing gets cut off ================= */
$('#bClaude').innerHTML = '⇪<span class="lng"> Send to Claude</span>';
$('#bApply').innerHTML = '⇩<span class="lng"> Apply Claude’s edit</span>';
$('#bAppFs').insertAdjacentHTML('beforebegin', '<button id="bLeftTg" class="panelTg" title="Show / hide the clips panel (left)">◧ Clips</button><button id="bRightTg" class="panelTg" title="Show / hide the edit panel (right)">Edit ◨</button>');
function setPanel(which, show) {
  const cls = which === 'left' ? 'noLeft' : 'noRight';
  document.body.classList.toggle(cls, !show);
  $(which === 'left' ? '#bLeftTg' : '#bRightTg').classList.toggle('off', !show);
  localStorage.setItem('pcam.' + cls, show ? '' : '1');
  requestAnimationFrame(() => { fitPreview(); renderTimeline(); });
}
$('#bLeftTg').onclick = () => setPanel('left', document.body.classList.contains('noLeft'));
$('#bRightTg').onclick = () => setPanel('right', document.body.classList.contains('noRight'));
if (localStorage.getItem('pcam.noLeft')) setPanel('left', false);
if (localStorage.getItem('pcam.noRight')) setPanel('right', false);
// the full-screen button gets a label so it's easy to find
$('#bAppFs').textContent = '⛶ Full screen';
const _fsLabel = () => { $('#bAppFs').textContent = docFs() ? '✕ Exit full screen' : '⛶ Full screen'; };
document.addEventListener('fullscreenchange', _fsLabel); document.addEventListener('webkitfullscreenchange', _fsLabel);

/* ================= left panel: "In your video" list (drag to reorder) + ⋯ menus with delete ================= */
$('#bin').insertAdjacentHTML('afterend', '<h3 id="orderHead">In your video <span class="hint" style="text-transform:none;letter-spacing:0;font-weight:400">— drag ⋮⋮ to reorder</span></h3><div id="order"></div>');
function popMenu(anchor, items) {
  const m = $('#ctxMenu'), r = anchor.getBoundingClientRect();
  m.innerHTML = items.map(([l, , danger], i) => `<button data-ci="${i}" ${danger ? 'class="danger"' : ''}>${l}</button>`).join('');
  m.style.display = 'flex'; const mr = m.getBoundingClientRect();
  m.style.left = clamp(r.right - mr.width, 6, innerWidth - mr.width - 6) + 'px';
  m.style.top = (r.bottom + mr.height + 6 < innerHeight ? r.bottom + 4 : Math.max(6, r.top - mr.height - 4)) + 'px';
  m.querySelectorAll('button').forEach(b => b.onclick = e => { e.stopPropagation(); m.style.display = 'none'; const res = items[+b.dataset.ci][1](); if (typeof res === 'string') status(res); });
}
function thumbCopy(a, size = 40) {
  const c = document.createElement('canvas'); c.width = c.height = 88; c.style.width = c.style.height = size + 'px';
  if (a && a.thumb) c.getContext('2d').drawImage(a.thumb, 0, 0); return c;
}
function moveClip(c, to) {
  const i = S.clips.indexOf(c); to = clamp(to, 0, S.clips.length - 1); if (i < 0 || i === to) return;
  snap(true); S.clips.splice(i, 1); S.clips.splice(to, 0, c); renderAll(); save();
  return `Moved to position ${to + 1}.`;
}
function deleteClip(c) { sel = { kind: 'clip', id: c.id }; multi = []; del(); return 'Clip deleted (Undo brings it back).'; }
function duplicateClip(c) { snap(true); const n = { ...JSON.parse(JSON.stringify(c)), id: uid() }; S.clips.splice(S.clips.indexOf(c) + 1, 0, n); renderAll(); save(); return 'Duplicated.'; }
async function deleteAsset(a) {
  const uses = S.clips.filter(c => c.asset === a.id).length + S.audio.filter(x => x.asset === a.id).length + S.layers.filter(y => y.asset === a.id).length;
  if (!confirm(`Delete ${assetName(a)}?` + (uses ? `\n\nIt is used ${uses} time${uses > 1 ? 's' : ''} in your video — ${uses > 1 ? 'those' : 'that'} will be removed too.` : '') + '\n\nYou can re-import the file later.')) return;
  snap(true);
  S.clips = S.clips.filter(c => c.asset !== a.id); S.audio = S.audio.filter(x => x.asset !== a.id); S.layers = S.layers.filter(y => y.asset !== a.id);
  if (S.names) delete S.names[a.id];
  if (a.el && a.el.pause) a.el.pause();
  if (a.url) setTimeout(() => URL.revokeObjectURL(a.url), 1000);
  delete assets[a.id]; sel = null; multi = [];
  try { await mReq('readwrite', s => s.delete(a.id)); } catch (e) { }
  renderAll(); save();
  status(`Deleted ${assetName(a)}.`);
}
function clipMenu(c, btn) {
  const i = S.clips.indexOf(c), a = assets[c.asset], n = S.clips.length, items = [];
  if (i > 0) items.push(['⇡ Move to start', () => moveClip(c, 0)], ['↑ Move up', () => moveClip(c, i - 1)]);
  if (i < n - 1) items.push(['↓ Move down', () => moveClip(c, i + 1)], ['⇣ Move to end', () => moveClip(c, n - 1)]);
  items.push(['✎ Rename', () => renameItem(c)], ['⧉ Duplicate', () => duplicateClip(c)]);
  if (a && a.type === 'video' && !c.freeze) items.push(['♪ Extract audio', () => extractAudio(c)]);
  items.push(['🗑 Delete', () => deleteClip(c), true]);
  popMenu(btn, items);
}
function assetMenu(a, btn) {
  const items = [];
  if (!a.missing) {
    items.push(['＋ Add to the end of the video', () => { snap(true); if (a.type === 'audio') S.audio.push(newAud(a, T)); else S.clips.push(newClip(a)); renderAll(); save(); return `Added ${assetName(a)}.`; }]);
    if (a.type !== 'audio') items.push(['⧉ Add as overlay (at playhead)', () => { snap(true); addMediaLayer(a, T); }]);
    if (a.type === 'video') items.push(['♪ Use its sound only', () => audioFromAsset(a)]);
  } else items.push(['↻ Re-import this file', () => $('#file').click()]);
  items.push(['✎ Rename', () => renameAsset(a)], ['🗑 Delete file', () => { deleteAsset(a); }, true]);
  popMenu(btn, items);
}
// bin: one ⋯ button instead of a row of little buttons
const _rbDots = renderBin;
renderBin = function () {
  _rbDots();
  const list = Object.values(assets);
  $('#bin').querySelectorAll('.asset').forEach((d, i) => {
    const a = list[i]; if (!a) return;
    d.querySelectorAll('button').forEach(b => b.remove());
    const b = document.createElement('button'); b.className = 'small dots'; b.textContent = '⋯'; b.title = 'More: add, overlay, rename, delete…';
    b.onclick = e => { e.stopPropagation(); assetMenu(a, b); };
    d.appendChild(b);
  });
};
// the ordered list of clips in the edit
let ordDrag = null;
function renderOrder() {
  const box = $('#order'); if (!box || ordDrag) return;
  layout(); box.innerHTML = '';
  $('#orderHead').style.display = S.clips.length ? '' : 'none';
  S.clips.forEach((c, i) => {
    const a = assets[c.asset], r = document.createElement('div');
    r.className = 'ordRow' + (sel && sel.kind === 'clip' && sel.id === c.id ? ' on' : ''); r.dataset.id = c.id;
    r.innerHTML = `<span class="grip" title="Drag to reorder">⋮⋮</span><span class="num">${i + 1}</span>`;
    r.appendChild(thumbCopy(a));
    const t = document.createElement('div'); t.className = 'ot';
    t.innerHTML = `<div class="nm"></div><div class="meta">${fmt(c._s).slice(0, 5)} · ${clipLen(c).toFixed(1)}s${c.freeze ? ' · freeze' : ''}${c.mute ? ' · muted' : ''}</div>`;
    t.querySelector('.nm').textContent = (c.freeze ? '❄ ' : '') + itemName(c);
    r.appendChild(t);
    const b = document.createElement('button'); b.className = 'small dots'; b.textContent = '⋯'; b.title = 'Move, rename, duplicate, delete…';
    b.onclick = e => { e.stopPropagation(); clipMenu(c, b); };
    r.appendChild(b);
    r.onclick = () => { stop(); sel = { kind: 'clip', id: c.id }; multi = []; seek(c._s + .001); renderTimeline(); renderInspector(); autoscroll(); };
    r.querySelector('.grip').onpointerdown = e => startOrdDrag(e, r);
    box.appendChild(r);
  });
}
function startOrdDrag(e, row) {
  e.preventDefault(); e.stopPropagation();
  const box = $('#order'), y0 = e.clientY; ordDrag = { row, moved: false };
  row.classList.add('dragging');
  const mv = ev => {
    const dy = ev.clientY - y0; if (Math.abs(dy) > 3) ordDrag.moved = true;
    row.style.transform = `translateY(${dy}px)`;
    // swap with neighbours as the row passes their middle
    const rows = [...box.children], i = rows.indexOf(row), rr = row.getBoundingClientRect(), mid = rr.top + rr.height / 2;
    const prev = rows[i - 1], next = rows[i + 1];
    if (prev && mid < prev.getBoundingClientRect().top + prev.offsetHeight / 2) { const h = prev.offsetHeight + 4; box.insertBefore(row, prev); ordDrag.shift = (ordDrag.shift || 0) - h; }
    else if (next && mid > next.getBoundingClientRect().top + next.offsetHeight / 2) { const h = next.offsetHeight + 4; box.insertBefore(next, row); ordDrag.shift = (ordDrag.shift || 0) + h; }
    row.style.transform = `translateY(${dy - (ordDrag.shift || 0)}px)`;
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    row.classList.remove('dragging'); row.style.transform = '';
    const ids = [...box.children].map(r => r.dataset.id), before = S.clips.map(c => c.id).join();
    ordDrag = null;
    if (ids.join() !== before) { snap(true); S.clips = ids.map(id => S.clips.find(c => c.id === id)).filter(Boolean); renderAll(); save(); status('Clips reordered (Undo puts them back).'); }
    else renderOrder();
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
const _rtOrder = renderTimeline;
renderTimeline = function () { _rtOrder(); renderOrder(); };
renderOrder();
