/* PCAM — picture quality across formats (Auto export size, per-clip sharpness check)
   and the ❓ Help panel (quick answers, next to 📖 Guide). */

/* ================= quality: every format as sharp as the clips allow ================= */
// Size of a clip's original picture (a light editing copy is smaller than the file we export from)
const srcSize = a => [a.srcW || a.w || 0, a.srcH || a.h || 0];
// How much of the source one output pixel needs at 1080-based size: >1 means the clip has more detail than 1080p shows
function clipNeed(c, a) {
  const [w, h] = ASPECTS[S.aspect]; let [ew, eh] = srcSize(a); if (!ew || !eh) return 0;
  if (Math.round((((c.rotate || 0) % 360) + 360) % 360 / 90) % 2) [ew, eh] = [eh, ew];
  const s = ((c.fit || 'cover') === 'cover' ? Math.max : Math.min)(w / ew, h / eh) * Math.max(c.zoom || 1, c.zoomEnd != null && c.zoomEnd !== '' ? +c.zoomEnd : 0);
  return { s, ew, eh, w, h };
}
// Auto export size: the smallest standard size that keeps every clip's full detail, in any format (9:16, 16:9, 1:1, 4:5)
function autoRes() {
  let need = 1;
  for (const c of S.clips) {
    const a = assets[c.asset]; if (!a || a.type === 'audio') continue;
    const n = clipNeed(c, a); if (n && n.s) need = Math.max(need, Math.min(1 / n.s, Math.min(n.ew, n.eh) / 1080)); // never bigger than the clip itself
  }
  const top = typeof fastOk === 'function' && fastOk() ? 2160 : 1440;
  for (const r of [1080, 1440, 2160]) if (r >= top || need * 1080 <= r * 1.06) return String(Math.min(r, top));
  return String(top);
}
// The check under a clip's “Frame fill”: how sharp this clip will look in this format
function clipQualityHtml(c, a) {
  const n = clipNeed(c, a); if (!n || !n.s || a.type === 'audio') return '';
  const q = +exportRes() / 1080, W = Math.round(n.w * q), H = Math.round(n.h * q);
  const usedW = Math.min(n.ew, Math.round(n.w / n.s)), usedH = Math.min(n.eh, Math.round(n.h / n.s));
  const fill = (c.fit || 'cover') === 'cover', usedPct = Math.round(100 * usedW * usedH / (n.ew * n.eh));
  const can = autoRes(), better = +can > +exportRes() && 1 / n.s > q * 1.06;
  const autoBtn = better ? `<button class="small" id="qAuto">Export at ${can}p to keep all its detail</button>` : '';
  if (n.s <= 1.08) return `<div class="qHint ok">✓ Sharp: ${!fill ? `the whole ${n.ew}×${n.eh} picture fits in` : usedPct < 98 ? `uses ${usedW}×${usedH} of its ${n.ew}×${n.eh} picture →` : `${n.ew}×${n.eh} →`} the ${W}×${H} export.${autoBtn}</div>`;
  const sharp = Math.max(5, Math.round(100 / n.s));
  return `<div class="qHint">⚠ Softer than the original (about ${sharp}% as sharp): ${fill && usedPct < 98 ? `${S.aspect} only fits ${usedW}×${usedH} of this ${n.ew}×${n.eh} clip (${usedPct}% of the picture)` : `this ${n.ew}×${n.eh} clip`}, stretched to fill ${W}×${H}.
    ${autoBtn}${fill && usedPct < 90 ? '<button class="small" id="qBlur">Keep whole picture (blurred background)</button>' : ''}${(c.zoom || 1) > 1 ? '<button class="small" id="qZoom">Zoom back to 1×</button>' : ''}</div>`;
}
const _riQ = renderInspector;
renderInspector = function () {
  _riQ();
  const o = typeof findSel === 'function' ? findSel() : null;
  if (!o || !sel || sel.kind !== 'clip' || o.freeze) return;
  const a = assets[o.asset]; if (!a) return;
  const f = $('#inspector [data-k="fit"]'); const row = f && (f.closest('.field') || f.parentElement); if (!row) return;
  row.insertAdjacentHTML('afterend', clipQualityHtml(o, a));
  const go = fn => () => { snap(true); fn(); save(); draw(); renderInspector(); };
  if ($('#qBlur')) $('#qBlur').onclick = go(() => { o.fit = 'blur'; });
  if ($('#qZoom')) $('#qZoom').onclick = go(() => { o.zoom = 1; o.zoomEnd = null; });
  if ($('#qAuto')) $('#qAuto').onclick = () => { localStorage.setItem('pcam.res', 'auto'); renderInspector(); status(`Export set to Auto — ${exportRes()}p for this project.`); };
};
CMDS.unshift([/^(best|auto|max(imum)?) (quality|resolution)$/, () => { localStorage.setItem('pcam.res', 'auto'); renderInspector(); return `Export set to Auto: ${exportRes()}p, the sharpest your clips allow in ${S.aspect}.`; }]);

/* ================= ❓ Help: quick answers ================= */
const HELP = [
  ['Picture quality', [
    ['Does a clip lose quality when I import it?', `No. PCAM keeps your original file exactly as it is — nothing is re-compressed or shrunk when you import. Export always reads from that original.`],
    ['Why does the preview look a bit soft?', `<b>Preview: fast</b> (top bar) draws the preview at half size so it plays smoothly. Choose <b>Preview: full</b> to see it sharp. Big 4K clips also play from a light 720p copy while you edit (<b>Smooth 4K editing</b>, under Export when nothing is selected). <b>Neither affects the exported video.</b>`],
    ['Will 9:16, 16:9, 1:1 and 4:5 all be the same quality?', `Yes. Every format exports at the same sharpness for the size you choose (1080p = 1080 px on the short side: 1080×1920, 1920×1080, 1080×1080, 1080×1350). With <b>Resolution: Auto</b> (the default) PCAM picks 1080p, 1440p or 4K per project — the smallest size that keeps every clip's full detail in that format, so nothing is wasted or thrown away.`],
    ['My landscape clip looks soft or blurry in a 9:16 video', `A sideways (16:9) clip in a tall (9:16) video is zoomed in to fill the frame, so only the middle third of the picture is used — a 1080p clip gives just 608×1080 pixels to fill 1080×1920. Select the clip: under <b>Frame fill</b> PCAM shows how sharp it will be. Fixes: <b>Keep whole picture (blurred background)</b>, film in the same shape you export, or film in 4K (a 4K landscape clip fills 9:16 at full 1080p sharpness).`],
    ['Does zooming in lower quality?', `Yes — zooming crops into the picture just like a format change. The check under Frame fill tells you when a zoom makes the clip softer. 4K footage gives you room to zoom about 2× with no loss in a 1080p export.`],
    ['What export settings give the best quality?', `<b>Resolution: Auto</b> (or the same size as your footage), <b>30 fps</b> (or 60 if you filmed at 60), and export on the device that has the original clips. PCAM uses a high bitrate (up to 60 Mbps for 4K), so the re-encode is very hard to see.`],
    ['My iPhone video looks less bright / colourful', `iPhones film HDR. Browsers edit in standard colour (SDR), so PCAM converts it — the size and sharpness stay the same, but highlights can look a little flatter than in Photos. To avoid it: iPhone Settings → Camera → Record Video → turn off <b>HDR Video</b>.`],
    ['Why is my video 540p on my other device?', `Clips sync to your Google Drive at full quality — unless <b>Full quality</b> is off under ☁, or your Drive was nearly full; then long clips go up as small 540p copies. Export on the device that has the originals, or import the original clip again on this one, for full quality.`],
    ['Where are my projects saved?', `Signed in, in <b>your own Google Drive</b>, in a folder called “PCAM” (one file per project, plus your clips). PCAM can only see the files it made — nothing else in your Drive. Not signed in, they stay on this device only.`],
    ['Why does it say “☁ Tap to sync”?', `Google lets PCAM keep its Drive access for an hour at a time. Tap the button once (Google may flash a small window) and syncing carries on. Your edits are kept on the device meanwhile.`],
  ]],
  ['Importing', [
    ['My iPhone video won\'t open, or has sound but no picture', `It's probably HEVC (High Efficiency). Use Safari or Chrome, or set iPhone Settings → Camera → Formats → <b>Most Compatible</b>.`],
    ['My HEIC photo won\'t open', `Share it as a JPEG, or set iPhone Settings → Camera → Formats → <b>Most Compatible</b>.`],
    ['Can I use 4K clips?', `Yes. They edit smoothly from a light copy and export in full 4K (Chrome, Edge, or Safari 26+).`],
  ]],
  ['Exporting', [
    ['Can I leave the tab while it exports?', `Yes, with fast export (Chrome, Edge, Safari 26+): switch tabs and the tab title shows progress. On older browsers export plays through once in real time — keep the tab visible.`],
    ['The export has no sound', `Check no clips are muted and the audio lanes aren't switched off (♪ in the timeline). On iPhones older than iOS 26, PCAM exports in real time so the sound records properly — keep the screen on.`],
    ['How do I post straight to TikTok / Instagram?', `On a phone, Export → Share → pick the app, or <b>Save to Photos</b> first.`],
  ]],
  ['Editing', [
    ['How do I delete a text or overlay?', `Right-click it on the preview (hold your finger on it on a phone) → <b>🗑 Remove</b>. Undo brings it back.`],
    ['The preview is too small when the timeline is showing', `Pull the bar under the preview all the way down: the edited draft fills the screen and the timeline moves underneath. Scroll down (or tap <b>▾ Timeline</b>, bottom right) to edit, <b>▴ Preview</b> to go back up. Drag the bar up to return to the normal layout. Tapping the bar opens the full-screen viewer.`],
    ['Can PCAM make a whole video from my camera roll (day in my life, BTS recap…)?', `Yes — tap <b>✦ Make a video</b> next to the command box, or type it, e.g. “make a bts recap from 1 Dec to 7 Dec” or “search my camera roll and make a day in my life video”. Pick the clips (on iPhone, tap <b>Select</b> in Photos and slide across that week). PCAM reads when each was filmed, keeps the ones from your dates, picks the best moments and edits them in order with day labels or times. Add a song and fast styles are cut to its beat. Type “remix” for another version or “make it 30 seconds”. A web app can't look through your camera roll on its own — you choose the clips, PCAM does the rest.`],
    ['Can it use a whole album and pick the best clips?', `Yes. iPhone: in <b>✦ Make a video</b> tap 📷 → <b>Albums</b> → the album → <b>Select</b> → slide your finger across them all (Safari can't open an album by name, so you pick it there). Computer: tap 📁 and choose the folder your albums are in — each sub-folder shows as an album chip, and PCAM remembers the folder so you can type “make a trip video from my Japan album”. Pick as many clips as you like: PCAM quickly checks each one and keeps the sharpest, best-lit, liveliest ones, skips near-duplicates and covers every day. Only the winners are loaded.`],
    ['Can Make a video use my script?', `Yes — type it in the Script box in the ✦ sheet (or say “make a day in my life with my script”). Each line goes on screen across the video; tick <b>Read it out</b> for an AI voiceover (the video is made long enough for it).`],
    ['The phone app feels slow — what helps?', `PCAM now only redraws the preview when something changes, so scrolling and typing stay smooth. On older phones also turn on proxies for 4K clips and close other tabs.`],
    ['What kinds of video can it make?', `Day in my life, BTS recap, Trip / travel, Week / month recap, Highlights / montage, Cinematic, Vlog, Routine / GRWM, Photo dump, Event / party and Gym / sport. Add “cinematic”, “black and white” or “vintage” to any of them, a length (“45 seconds”, “2 minutes”) and a shape (“for YouTube” = 16:9).`],
    ['How do I select or delete several clips at once?', `Tap <b>☑ Select</b> in the timeline bar (or <b>Select</b> next to “In your video”), then tap the clips you want — they highlight. <b>Select all</b> picks every clip (Ctrl/⌘+A on a computer). <b>🗑 Delete</b> removes them all; Undo brings them back. For imported files, use <b>☑ Select files</b> above the Clips list. You can also type “select all clips” or “delete all clips”.`],
    ['How do I copy edits from one clip to another (like Photos)?', `Select the clip you like → <b>📋 Copy edits</b> (Edit panel, its ⋯ menu, or right-click / hold on it in the timeline; ${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'}+Shift+C). A bar appears over the timeline: tap clips one by one to paste, or <b>Paste to all clips</b>. <b>Choose edits…</b> picks what comes over (look & colour, framing, effects, transitions, sound, speed, keyframes). Undo works after every paste; <b>✕ Done</b> when finished.`],
    ['The raw clip is in the way', `Swipe it left to hide it; tap or swipe right on <b>▸ Raw</b> at the edge to bring it back.`],
    ['I made a mistake', `<b>↶ Undo</b> (top bar) or ${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'}+Z. Your project saves itself as you go.`],
    ['Where is everything explained?', `<b>📖 Guide</b> walks through every feature, with search.`],
  ]],
];
$('#bGuide').insertAdjacentHTML('afterend', '<button id="bHelp" title="Quick answers">❓ Help</button>');
document.body.insertAdjacentHTML('beforeend', `<div id="helpBg"><div id="helpBox" role="dialog" aria-label="PCAM help">
  <div class="gHead"><b>Help</b><input type="text" id="hFind" placeholder="Ask a question… e.g. blurry, sound, 4K"><button id="hClose" title="Close (Esc)">✕</button></div>
  <div id="hList"></div></div></div>`);
function renderHelp(q = '') {
  q = q.trim().toLowerCase(); const words = q.split(/\s+/).filter(w => w.length > 1).map(w => w.length > 5 ? w.slice(0, -2) : w); // blurry → blur, colours → colou
  const tmp = document.createElement('div');
  const html = HELP.map(([sec, items]) => {
    const hit = items.filter(([t, a]) => { tmp.innerHTML = a; const txt = (t + ' ' + tmp.textContent).toLowerCase(); return !words.length || words.some(w => txt.includes(w)); });
    return hit.length ? `<h3>${sec}</h3>` + hit.map(([t, a]) => `<details${words.length ? ' open' : ''}><summary>${t}</summary><div>${a}</div></details>`).join('') : '';
  }).join('');
  $('#hList').innerHTML = html || `<p class="hint">No answer for that yet — try <b>📖 Guide</b>, or type what you want in the command box.</p>`;
}
function openHelp(q = '') { $('#helpBg').style.display = 'flex'; $('#hFind').value = q; renderHelp(q); if (!q && innerWidth > 700) $('#hFind').focus(); }
const closeHelp = () => { $('#helpBg').style.display = 'none'; };
$('#bHelp').onclick = () => openHelp();
$('#hClose').onclick = closeHelp;
$('#helpBg').onclick = e => { if (e.target.id === 'helpBg') closeHelp(); };
$('#hFind').oninput = () => renderHelp($('#hFind').value);
$('#hFind').onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') closeHelp(); };
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#helpBg').style.display === 'flex') closeHelp(); });
CMDS.unshift([/^help (?:with |me with )?(.+)$/, m => { openHelp(m[1]); return 'Opened help.'; }]);
