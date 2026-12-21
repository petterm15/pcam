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
