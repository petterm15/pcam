/* PCAM — right-click (or long-press) any text / overlay on the preview to remove it,
   swipe the raw clip away to the left (and back), and the user guide (📖 Guide, top left). */
'use strict';

/* ================= right-click / long-press on the preview ================= */
function previewHit(e) {
  const r = draft.getBoundingClientRect(); const px = (e.clientX - r.left) * W / r.width, py = (e.clientY - r.top) * H / r.height;
  const hit = Object.entries(textBoxes).reverse().find(([, b]) => b.w > 0 && px > b.x - 10 && px < b.x + b.w + 10 && py > b.y - 10 && py < b.y + b.h + 10);
  if (!hit) return null;
  const L = S.texts.find(x => x.id === hit[0]); if (L) return { kind: 'text', o: L };
  const y = (S.layers || []).find(x => x.id === hit[0]); return y ? { kind: 'layer', o: y } : null;
}
function itemLabel(h) { return h.kind === 'text' ? `text “${String(h.o.text || '').replace(/\n/g, ' ').slice(0, 20)}”` : typeof layerLabel === 'function' ? layerLabel(h.o).replace(/^\S+\s/, '') : 'overlay'; }
function removeItem(h) {
  snap(true);
  if (h.kind === 'text') S.texts = S.texts.filter(x => x !== h.o); else S.layers = S.layers.filter(x => x !== h.o);
  if (sel && sel.id === h.o.id) sel = null; multi = multi.filter(m => m.id !== h.o.id);
  renderAll(); save(); draw();
  return `Removed the ${itemLabel(h)}. Ctrl+Z (or ↶ Undo) brings it back.`;
}
function previewMenu(h, x, y) {
  sel = { kind: h.kind, id: h.o.id }; multi = []; renderInspector(); renderTimeline(); draw();
  const m = $('#ctxMenu'), items = [
    ['🗑 Remove ' + itemLabel(h), () => status(removeItem(h)), 'danger'],
    ['Duplicate', () => { copyItem(); const keep = T; seek(h.o.end); pasteItem(); seek(keep); }],
    ['Trim to here (end)', () => { if (T > h.o.start + .05) { snap(true); h.o.end = T; renderAll(); save(); } }],
  ];
  if (h.kind === 'layer') items.push(['Bring to front', () => { snap(true); S.layers = [...S.layers.filter(q => q !== h.o), h.o]; renderAll(); save(); }], ['Send to back', () => { snap(true); S.layers = [h.o, ...S.layers.filter(q => q !== h.o)]; renderAll(); save(); }]);
  items.push(['◎ Track motion', () => trackMotion(h.o, h.kind).then(status)]);
  m.innerHTML = items.map(([l, , c], i) => `<button data-pi="${i}" ${c ? `class="${c}"` : ''}>${esc(l)}</button>`).join('');
  m.style.transform = ''; m.style.display = 'flex'; const r = m.getBoundingClientRect();
  m.style.left = clamp(x, 6, innerWidth - r.width - 6) + 'px'; m.style.top = clamp(y, 6, innerHeight - r.height - 6) + 'px';
  m.querySelectorAll('button').forEach(b => b.onclick = () => { m.style.display = 'none'; items[+b.dataset.pi][1](); });
  if (navigator.vibrate) navigator.vibrate(12);
}
// a right-click must not start dragging the item
$('#views').addEventListener('pointerdown', e => { if (e.button === 2 && e.target === draft) e.stopPropagation(); }, true);
draft.addEventListener('contextmenu', e => {
  e.preventDefault(); const h = previewHit(e);
  if (!h) return status('Right-click a text or overlay on the preview to remove it.');
  previewMenu(h, e.clientX, e.clientY);
});
// phones: hold a finger on it
let lpT = null;
draft.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return; clearTimeout(lpT);
  const x0 = e.clientX, y0 = e.clientY, h = previewHit(e); if (!h) return;
  const cancel = () => { clearTimeout(lpT); removeEventListener('pointermove', mv); removeEventListener('pointerup', cancel); };
  const mv = e2 => { if (Math.hypot(e2.clientX - x0, e2.clientY - y0) > 10) cancel(); };
  lpT = setTimeout(() => { cancel(); undoStack.pop(); previewMenu(h, x0, y0); }, 550);
  addEventListener('pointermove', mv); addEventListener('pointerup', cancel);
});
addEventListener('pointerdown', e => { const m = $('#ctxMenu'); if (m.style.display === 'flex' && !m.contains(e.target)) m.style.display = 'none'; }, true);

/* ================= swipe the raw clip out of the way ================= */
const rawW = $('#rawWrap'), views = $('#views');
views.style.position = 'relative';
views.insertAdjacentHTML('beforeend', '<button id="rawTab" title="Bring the raw clip back (or swipe right from here)">▸ Raw</button>');
rawW.querySelector('.lbl').innerHTML = 'Raw clip <span class="swipeHint">‹ swipe to hide</span>';
function setRaw(on, quiet) {
  const cb = $('#showRaw'); if (cb.checked !== on) { cb.checked = on; cb.dispatchEvent(new Event('change')); }
  localStorage.setItem('pcam.rawOff', on ? '' : '1');
  $('#rawTab').classList.toggle('on', !on);
  if (!quiet) status(on ? 'Raw clip is back.' : 'Raw clip hidden — swipe right from ▸ Raw (or tap it) to bring it back.');
}
$('#showRaw').addEventListener('change', e => { localStorage.setItem('pcam.rawOff', e.target.checked ? '' : '1'); $('#rawTab').classList.toggle('on', !e.target.checked); });
rawW.addEventListener('pointerdown', e => {
  if (e.button > 0) return; const x0 = e.clientX, y0 = e.clientY; let dx = 0, horiz = null;
  const mv = e2 => {
    dx = e2.clientX - x0; const dy = e2.clientY - y0;
    if (horiz === null && Math.hypot(dx, dy) > 8) horiz = Math.abs(dx) > Math.abs(dy);
    if (!horiz) return; e2.preventDefault();
    rawW.style.transition = 'none'; rawW.style.transform = `translateX(${Math.min(0, dx)}px)`; rawW.style.opacity = String(clamp(1 + Math.min(0, dx) / 300, .2, 1));
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
    rawW.style.transition = 'transform .18s, opacity .18s';
    if (horiz && dx < -60) { rawW.style.transform = 'translateX(-120%)'; rawW.style.opacity = '0'; setTimeout(() => { rawW.style.transform = rawW.style.opacity = rawW.style.transition = ''; setRaw(false); }, 180); }
    else { rawW.style.transform = ''; rawW.style.opacity = ''; }
  };
  addEventListener('pointermove', mv, { passive: false }); addEventListener('pointerup', up);
});
$('#rawTab').addEventListener('pointerdown', e => {
  e.preventDefault(); const x0 = e.clientX; let moved = 0;
  const mv = e2 => { moved = e2.clientX - x0; $('#rawTab').style.transform = `translateX(${clamp(moved, 0, 120)}px)`; };
  const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); $('#rawTab').style.transform = ''; if (moved > 30 || Math.abs(moved) < 6) setRaw(true); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up);
});
if (localStorage.getItem('pcam.rawOff') === '1') setRaw(false, true);
CMDS.unshift([/^(hide|show) (the )?raw( clip| view)?$/, m => { setRaw(m[1] === 'show', true); return m[1] === 'show' ? 'Raw clip shown.' : 'Raw clip hidden.'; }]);

/* ================= the user guide ================= */
const isMac = /Mac/.test(navigator.platform);
const GUIDE = [
  ['Start here', `
    <p><b>PCAM</b> is a video editor that runs in your browser on iPhone, Android, Mac or PC. Your clips stay on your device unless you sign in to sync them.</p>
    <ol>
      <li><b>Import</b> — tap <b>+ Import clips</b> (on a phone: Camera roll, Files or Record), or drag files onto the left panel.</li>
      <li><b>Arrange</b> — clips play in order on the VIDEO lane of the timeline. Drag them to reorder, or use the ⋮⋮ handles in “In your video”.</li>
      <li><b>Edit</b> — tap a clip, text, sound or overlay to select it. Its settings appear in the <b>Edit</b> panel (right side, or the Edit tab on a phone).</li>
      <li><b>Export</b> — <b>Export video</b> (top right). On a phone the video can go straight to Photos, TikTok or Instagram.</li>
    </ol>
    <p>Undo anything with <b>↶ Undo</b> or ${isMac ? '⌘' : 'Ctrl'}+Z. Your project saves automatically.</p>`],
  ['The screen', `
    <ul>
      <li><b>Top bar</b>: ☁ Sign in, 📖 Guide, Import, format (9:16, 16:9…), preview quality, undo/redo, ◧ Clips and Edit ◨ (show/hide the side panels), ⛶ Full screen, Export.</li>
      <li><b>Preview</b>: <b>Raw clip</b> (the untouched footage) beside <b>Edited draft</b> (what you'll export). Swipe the raw clip to the left to hide it; tap or swipe right on <b>▸ Raw</b> to bring it back.</li>
      <li><b>Zoom slider</b> next to the preview zooms up to 800% (or pinch). Drag an empty spot to move around.</li>
      <li><b>Pull-down bar</b> under the preview: drag for a bigger preview; pull it all the way down for a <b>big preview</b> that fills the screen, then scroll down (or tap <b>▾ Timeline</b>) for the timeline. Drag the bar back up to shrink it. Tap the bar (or ⛶ Watch, V) for a full-screen viewer.</li>
      <li><b>Command box</b>: type what you want in plain English (see “Typing commands”).</li>
      <li><b>Timeline</b>: layers (L1, L2…) on top, then VIDEO, TEXT and AUDIO lanes. The white line is the playhead.</li>
    </ul>`],
  ['Cutting & trimming', `
    <ul>
      <li><b>Split</b> (✂ or S) cuts the selected item at the playhead. <b>Delete</b> removes it.</li>
      <li>Drag the <b>edges</b> of a clip to trim it. <b>Q</b> / <b>W</b> trim the start / end to the playhead. Alt+drag an edge rolls the cut between two clips.</li>
      <li><b>⇔ Slip (Y)</b>: drag a clip to show an earlier or later part of it without moving it. <b>⇄ Slide (U)</b>: drag a clip between its neighbours. Esc returns to the normal tool. The ◀ ▶ buttons in the clip's Edit panel do it one frame at a time.</li>
      <li><b>❄ Freeze</b> (F) holds the current frame. <b>✦ Cut silences</b> removes pauses from a talking clip.</li>
      <li><b>Edit by text</b>: after Auto-captions, the transcript shows every word — select words and delete them to cut that part of the video, or remove all “um”s in one go.</li>
      <li><b>Speed</b> 0.1–8×, speed ramps, reverse — in the clip's Edit panel.</li>
      <li><b>Ripple</b> (tick “ripple”) keeps text and sounds lined up when clips get shorter or are deleted. <b>Snap</b> pulls things onto cuts.</li>
    </ul>`],
  ['Text & captions', `
    <ul>
      <li><b>T + Text</b> (or T) adds text at the playhead. Drag it on the preview to move it; style it in the Edit panel (fonts, colours, animations, keyframes).</li>
      <li><b>✦ Auto-captions</b> writes captions from the speech, on your device. Change the style of all captions at once; translate them into 20+ languages.</li>
      <li><b>Text behind the person</b>: choose “Behind subject” — the AI cuts the person out so the text sits behind them.</li>
      <li>The ⇤ ⇥ bars on a selected text slide it exactly onto the nearest cut. “To clip end” / “Match clip” make it last exactly as long as the clip.</li>
      <li><b>Remove</b>: right-click the text on the preview (hold your finger on it on a phone) → 🗑 Remove. Or select it and press Delete.</li>
    </ul>`],
  ['Overlays & layers', `
    <ul>
      <li><b>⧉ Layers</b> adds picture-in-picture video or photos, logos, shapes, stickers, blur / pixelate / black boxes and automatic face blur.</li>
      <li>Drag an overlay on the preview to move it; drag its bottom-right corner to resize. Each one has green screen, background removal, masks, blend modes, borders, shadows and animations.</li>
      <li><b>Behind subject</b> puts an overlay behind the person in the video.</li>
      <li><b>◎ Track motion</b>: put a blur box, sticker, overlay or text on something, move the playhead to where it starts and press Track — it follows the movement until the shot changes.</li>
      <li><b>Remove</b>: right-click it on the preview (or hold your finger on it) → 🗑 Remove. Also: Bring to front, Send to back, Duplicate.</li>
    </ul>`],
  ['Colour & effects', `
    <ul>
      <li><b>✦ Make a video</b> (next to the command box): pick a style — Day in my life, BTS recap, Trip, Week/month recap, Highlights, Cinematic, Vlog, Routine/GRWM, Photo dump, Event, Gym — and the dates, then choose clips from your camera roll (or a folder). PCAM reads when each clip was filmed, keeps the ones from your dates, picks the liveliest moments and edits them in order, with day labels or time stamps. Or type it: <i>“make a bts recap from 1 Dec to 7 Dec”</i>, <i>“search my camera roll and make a day in my life”</i>, <i>“30 second highlight reel from last week”</i>. Then “remix”, “make it 30 seconds” or “make it cinematic”.</li>
      <li><b>Albums &amp; best clips:</b> pick a whole album — on iPhone tap 📷 → <b>Albums</b> → your album → <b>Select</b> → slide across them all; on a computer tap 📁 and choose the folder your albums are in (each sub-folder is an album; PCAM remembers it, so you can type “make a trip video from my Japan album”). Pick hundreds — PCAM quickly checks each one and keeps the best: sharp, bright enough, lively, no near-duplicates, every day covered. Tap <i>Use the best so far</i> to stop early.</li>
      <li><b>Script in Make a video:</b> type lines in the Script box — they go on screen across the video, and tick <i>Read it out</i> for an AI voiceover.</li>
      <li><b>📝 Script tab (phone):</b> under the timeline — the script box on its own, big enough to type in.</li>

      <li><b>☑ Select</b> (timeline bar, or Select next to “In your video”): tap clips to highlight several, or <b>Select all</b> (Ctrl/⌘+A), then <b>🗑 Delete</b>. <b>☑ Select files</b> above your imported clips does the same for files.</li>
      <li><b>📋 Copy edits / Paste edits</b> (like Photos): copy a clip's look, colour, framing and effects, then tap other clips to paste, or Paste to all clips. <b>Choose edits…</b> picks which parts.</li>
      <li><b>Looks</b> (B&W, Warm film, Tokyo night…), exposure, contrast, saturation, temperature, tint, fade.</li>
      <li><b>Colour wheels</b>, curves, LUTs (import your own .cube), and scopes (histogram, waveform, parade, vectorscope).</li>
      <li><b>Transitions</b> in and out of every clip (dissolve, flash, whip, zoom, glitch…), plus blur, shake, RGB split, zoom and pan with keyframes (◆ next to a slider).</li>
      <li><b>Templates</b> style the whole video at once; <b>Auto-reframe</b> follows the speaker's face when you change format.</li>
    </ul>`],
  ['Sound', `
    <ul>
      <li><b>♪ Music</b> adds a song; <b>● Voiceover</b> records your voice (with a teleprompter from your script).</li>
      <li><b>♫ SFX</b>: 18 built-in sound effects that work offline, your own library, and Freesound search.</li>
      <li>Volume, fades, ducking under speech, EQ, noise reduction, voice enhance and voice changer — select the sound or clip.</li>
      <li><b>♪ Extract audio</b> puts a clip's sound on its own track. <b>Fix loudness</b> sets speech to the level TikTok, Reels and YouTube use.</li>
      <li><b>Beat sync</b> finds the beats in your music, cuts on them and adds pulses or flashes.</li>
    </ul>`],
  ['Pro tools', `
    <ul>
      <li><b>⊞ Nest</b>: Shift+click two or more clips → Nest. They move as one and share a look, colour and zoom. Un-nest to separate them.</li>
      <li><b>▦ Multicam</b>: import 2–4 recordings of the same moment (each with sound), then Multicam. PCAM lines them up by their sound. Press play and tap an angle (or press 1–4) to cut to it. You can change a clip's angle later in its Edit panel.</li>
      <li><b>Smooth 4K editing</b>: 4K clips get a light editing copy automatically; export always uses the full-quality original. Switch it off under Export.</li>
      <li><b>Markers</b> (M), jump between them with [ and ]. ↑ / ↓ jump between cuts.</li>
    </ul>`],
  ['Exporting', `
    <ul>
      <li>Choose resolution (720p up to <b>2160p / 4K</b>) and frame rate (24, 30, 60) under Export, then <b>Export video</b>.</li>
      <li>Export renders faster than real time where the browser allows (Chrome, Edge, Safari 26+). You can switch tabs while it works — on iPhone, keep Safari open. Cancel any time.</li>
      <li>Also: captions as .srt, a GIF, audio only (WAV), a cover image, and project files you can open later.</li>
    </ul>`],
  ['Typing commands', `
    <p>Type in the command box and press Do it. You can chain with “then”. Examples:</p>
    <ul class="ex">
      <li>cut at 5 then black and white</li><li>add text "Wait for it" at 1 for 2</li><li>speed 2x</li><li>zoom in · shake · fade out</li>
      <li>music volume 30% · fade music</li><li>cut silences · remove fillers</li><li>slip left 5 frames · slide right 1s</li>
      <li>nest these · multicam · angle 2</li><li>track it · hide raw · export</li>
    </ul>
    <p>Type <b>help</b> for the full list.</p>`],
  ['Shortcuts', `
    <table class="keys">
      <tr><td>Space</td><td>Play / pause</td></tr><tr><td>J K L</td><td>Back 2s / pause / play</td></tr>
      <tr><td>← →</td><td>1 frame (Shift: 1 second)</td></tr><tr><td>↑ ↓</td><td>Previous / next cut</td></tr>
      <tr><td>S</td><td>Split</td></tr><tr><td>Q / W</td><td>Trim start / end to playhead</td></tr>
      <tr><td>Delete</td><td>Delete selected</td></tr><tr><td>T</td><td>Add text</td></tr><tr><td>F</td><td>Freeze frame</td></tr>
      <tr><td>M, [ ]</td><td>Marker, jump between markers</td></tr><tr><td>Y / U</td><td>Slip / Slide tool</td></tr>
      <tr><td>1–4</td><td>Multicam: cut to angle</td></tr><tr><td>V</td><td>Full-screen viewer</td></tr>
      <tr><td>Shift+F</td><td>App full screen</td></tr><tr><td>Z, + −</td><td>Preview zoom, timeline zoom</td></tr>
      <tr><td>${isMac ? '⌘' : 'Ctrl'}+Z / Shift+Z</td><td>Undo / redo</td></tr><tr><td>${isMac ? '⌘' : 'Ctrl'}+C / V</td><td>Copy / paste (Shift: attributes)</td></tr>
      <tr><td>Right-click</td><td>Menu (timeline items, and text / overlays on the preview)</td></tr>
    </table>`],
  ['Phone tips', `
    <ul>
      <li>Hold your finger on a clip in the timeline, or on a text / overlay in the preview, for its menu.</li>
      <li>Pinch the timeline to zoom it. Pull the bar under the preview down for a bigger view.</li>
      <li>Share → <b>Add to Home Screen</b> opens PCAM like an app, without Safari's bars.</li>
      <li>Big 4K files take a moment to open; PCAM makes a light copy so they play smoothly.</li>
    </ul>`],
  ['Accounts & sync', `
    <ul>
      <li><b>☁ Sign in</b> → <b>Continue with Google</b>, with the same Google account on your phone and computer. Projects save to <b>your own Google Drive</b> (a “PCAM” folder) and pick up changes from your other device.</li>
      <li>Clips upload too, at full quality, so a project opens ready to edit on the other device. Turn off <b>Full quality</b> under ☁ to send long clips as small 540p copies instead (less Drive space and mobile data).</li>
      <li>Google asks PCAM to check in every hour and each time you open it: when the button says <b>☁ Tap to sync</b>, tap it once.</li>
      <li>Free Google accounts have 15 GB. ☁ shows how much PCAM uses; <b>Free up space</b> removes the Drive clips of projects not opened for 2 weeks.</li>
    </ul>`],
];
$('#bCloud').insertAdjacentHTML('afterend', '<button id="bGuide" title="How to use PCAM">📖 Guide</button>');
document.body.insertAdjacentHTML('beforeend', `<div id="guideBg"><div id="guideBox" role="dialog" aria-label="PCAM guide">
  <div class="gHead"><b>PCAM guide</b><input type="text" id="gFind" placeholder="Search the guide…"><button id="gClose" title="Close (Esc)">✕</button></div>
  <div class="gBody"><nav id="gNav">${GUIDE.map(([t], i) => `<button data-g="${i}">${t}</button>`).join('')}</nav><div id="gText"></div></div></div></div>`);
function showGuide(i = 0) {
  $('#gText').innerHTML = `<h2>${GUIDE[i][0]}</h2>${GUIDE[i][1]}`; $('#gText').scrollTop = 0;
  $('#gNav').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.g === i));
}
function openGuide(i) { $('#guideBg').style.display = 'flex'; $('#gFind').value = ''; showGuide(i || 0); }
const closeGuide = () => { $('#guideBg').style.display = 'none'; };
$('#bGuide').onclick = () => openGuide(0);
$('#gClose').onclick = closeGuide;
$('#guideBg').onclick = e => { if (e.target.id === 'guideBg') closeGuide(); };
$('#gNav').onclick = e => { const b = e.target.closest('[data-g]'); if (b) showGuide(+b.dataset.g); };
$('#gFind').onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') closeGuide(); };
$('#gFind').oninput = () => {
  const q = $('#gFind').value.trim().toLowerCase(); if (!q) return showGuide(0);
  const tmp = document.createElement('div'), hits = [];
  GUIDE.forEach(([t, h]) => { tmp.innerHTML = h; tmp.querySelectorAll('li,p,tr').forEach(el => { if (el.textContent.toLowerCase().includes(q)) hits.push(`<li><small>${t}</small> — ${el.innerHTML}</li>`); }); });
  $('#gText').innerHTML = `<h2>“${esc(q)}”</h2>` + (hits.length ? `<ul>${hits.join('')}</ul>` : '<p>Nothing found — try another word.</p>');
  $('#gNav').querySelectorAll('button').forEach(b => b.classList.remove('on'));
};
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#guideBg').style.display === 'flex') closeGuide(); });
CMDS.unshift([/^(guide|manual|instructions|how do i use (this|pcam))$/, () => { openGuide(0); return 'Opened the guide.'; }]);
