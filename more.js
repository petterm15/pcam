/* PCAM — edit by text (transcript), filler/pause removal, one-click first draft,
   loudness normalize, share / save to Photos, clips kept on the device, cover image,
   SRT / GIF / audio-only export, Pexels stock, touch editing. */
'use strict';

/* ================= transcript: edit the video by editing the words ================= */
const FILLERS = ['um', 'umm', 'uh', 'uhh', 'uhm', 'erm', 'er', 'ah', 'ahh', 'hmm', 'mm', 'mhm', 'eh'];
const SOFT_FILLERS = ['like', 'you know', 'i mean', 'basically', 'actually', 'literally', 'so', 'kind of', 'sort of'];
const normW = w => w.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, '').trim();
function txWords() {
  layout(); const out = [];
  for (const c of S.clips) for (const w of (S.capSrc && S.capSrc[c.asset]) || []) {
    const mid = (w.s + w.e) / 2; if (mid < c.in || mid > c.out || c.freeze) continue;
    let s0 = c._s + tlAt(c, Math.max(w.s, c.in)), e0 = c._s + tlAt(c, Math.min(w.e, c.out)); if (e0 < s0) [s0, e0] = [e0, s0];
    out.push({ w: w.w, s: s0, e: e0 });
  }
  return out.sort((a, b) => a.s - b.s);
}
function wordCut(ws, i) {   // the time range to remove for word i (word + the gap after it)
  const w = ws[i], prev = ws[i - 1], next = ws[i + 1];
  const a = Math.max(prev ? prev.e : 0, w.s - .03), b = next ? Math.max(a + .05, Math.min(next.s - .03, w.e + .3)) : w.e + .05;
  return [a, b];
}
function mergeRanges(rs) {
  rs = rs.filter(r => r[1] - r[0] > .04).sort((a, b) => a[0] - b[0]); const m = [];
  for (const r of rs) { const l = m[m.length - 1]; if (l && r[0] <= l[1] + .05) l[1] = Math.max(l[1], r[1]); else m.push([...r]); }
  return m;
}
function removeRanges(rs, label) {
  rs = mergeRanges(rs); if (!rs.length) return 'Nothing to remove.';
  if (undoStack[undoStack.length - 1] !== JSON.stringify(S)) snap(true); else ripplePrepare();   // the command box may have saved this state already
  const total0 = total(), u0 = undoStack.length;
  for (const [a, b] of [...rs].reverse()) removeRange(a, b);   // back to front so earlier times stay valid
  undoStack.length = u0;   // one undo step for the whole operation
  sel = null; renderAll(); save(); renderTranscript();
  return `${label}: ${rs.length} cut${rs.length > 1 ? 's' : ''}, ${(total0 - total()).toFixed(1)}s shorter.`;
}
function fillerRanges(soft) {
  const ws = txWords(), rs = [];
  ws.forEach((w, i) => {
    const n = normW(w.w); if (FILLERS.includes(n)) rs.push(wordCut(ws, i));
    else if (soft) { const two = ws[i + 1] ? n + ' ' + normW(ws[i + 1].w) : ''; if (SOFT_FILLERS.includes(two)) { const r = wordCut(ws, i), r2 = wordCut(ws, i + 1); rs.push([r[0], r2[1]]); } else if (SOFT_FILLERS.includes(n) && !['so'].includes(n)) rs.push(wordCut(ws, i)); }
  });
  return rs;
}
function pauseRanges(min = .5) {
  const ws = txWords(), rs = [];
  for (let i = 1; i < ws.length; i++) { const gap = ws[i].s - ws[i - 1].e; if (gap > min) rs.push([ws[i - 1].e + .12, ws[i].s - .08]); }
  if (ws.length && ws[0].s > min) rs.push([0, ws[0].s - .1]);
  if (ws.length && total() - ws[ws.length - 1].e > min + .3) rs.push([ws[ws.length - 1].e + .25, total()]);
  return rs;
}
const removeFillers = soft => { if (!txWords().length) return 'Make auto-captions first (✦ Auto-captions) — the transcript comes from them.'; return removeRanges(fillerRanges(soft ?? localStorage.getItem('pcam.softFill') === '1'), 'Removed filler words'); };
const removePauses = min => { if (!txWords().length) return 'Make auto-captions first (✦ Auto-captions) — the transcript comes from them.'; return removeRanges(pauseRanges(min), 'Removed pauses'); };

document.querySelector('#bScriptText').closest('.row').insertAdjacentHTML('afterend', `
  <h3 id="txHead">Transcript <span class="hint">— edit the video by editing words</span></h3>
  <div id="tx" class="hint">Run ✦ Auto-captions and the words of your video appear here.</div>
  <div class="row" style="flex-wrap:wrap;margin-top:6px"><button class="small" id="txDel" title="Select words above (drag across them), then delete — that part of the video is cut">✂ Delete selected</button><button class="small" id="txFill" title="Removes um, uh, erm, hmm…">Remove fillers</button><button class="small" id="txPause" title="Removes gaps between words longer than half a second">Remove pauses</button></div>
  <label class="hint" style="display:flex;gap:6px;align-items:center;margin-top:4px"><input type="checkbox" id="txSoft" ${localStorage.getItem('pcam.softFill') === '1' ? 'checked' : ''}> also remove “like”, “you know”, “basically”…</label>`);
function renderTranscript() {
  const el = $('#tx'); if (!el) return; const ws = txWords();
  if (!ws.length) { el.className = 'hint'; el.textContent = 'Run ✦ Auto-captions and the words of your video appear here.'; return; }
  el.className = '';
  el.innerHTML = ws.map((w, i) => { const gap = i && ws[i].s - ws[i - 1].e > .5 ? `<span class="txgap" data-gap="${i}" title="${(ws[i].s - ws[i - 1].e).toFixed(1)}s pause — click to cut it">⋯</span> ` : ''; return `${gap}<span class="txw${FILLERS.includes(normW(w.w)) ? ' fill' : ''}" data-i="${i}">${w.w.replace(/</g, '&lt;')}</span> `; }).join('');
  el._ws = ws;
}
function txSelected() {
  const el = $('#tx'), s = getSelection(); if (!el._ws || !s.rangeCount || s.isCollapsed) return [];
  const r = s.getRangeAt(0); return [...el.querySelectorAll('.txw')].filter(sp => r.intersectsNode(sp)).map(sp => +sp.dataset.i);
}
function deleteSelectedWords() {
  const ids = txSelected(), ws = $('#tx')._ws; if (!ids.length) return 'Select words in the transcript first (drag across them).';
  const a = wordCut(ws, ids[0])[0], b = wordCut(ws, ids[ids.length - 1])[1]; getSelection().removeAllRanges();
  return removeRanges([[a, b]], `Cut “${ids.slice(0, 6).map(i => ws[i].w).join(' ')}${ids.length > 6 ? '…' : ''}”`);
}
$('#tx').addEventListener('click', e => {
  const sp = e.target.closest('.txw'), g = e.target.closest('.txgap'), ws = $('#tx')._ws; if (!ws) return;
  if (g) { const i = +g.dataset.gap; status(removeRanges([[ws[i - 1].e + .12, ws[i].s - .08]], 'Removed pause')); return; }
  if (sp && getSelection().isCollapsed) { stop(); seek(ws[+sp.dataset.i].s); }
});
$('#tx').addEventListener('keydown', e => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); status(deleteSelectedWords()); } });
$('#tx').tabIndex = 0;
$('#txDel').onclick = () => status(deleteSelectedWords());
$('#txFill').onclick = () => status(removeFillers());
$('#txPause').onclick = () => status(removePauses());
$('#txSoft').onchange = e => localStorage.setItem('pcam.softFill', e.target.checked ? '1' : '0');
let txCur = -1;
HOOKS.tick.push(() => {
  const el = $('#tx'); if (!el || !el._ws) return; const ws = el._ws; let i = -1;
  for (let k = 0; k < ws.length; k++) { if (ws[k].s <= T) i = k; else break; }
  if (i === txCur) return; const old = el.querySelector('.txw.cur'); if (old) old.classList.remove('cur');
  txCur = i; const sp = el.querySelector(`.txw[data-i="${i}"]`); if (sp) { sp.classList.add('cur'); if (playing) { const r = sp.getBoundingClientRect(), pr = el.getBoundingClientRect(); if (r.top < pr.top || r.bottom > pr.bottom) el.scrollTop += r.top - pr.top - 40; } }
});
const _rtTx = renderTimeline;
let txTimer; renderTimeline = function () { _rtTx(); clearTimeout(txTimer); txTimer = setTimeout(renderTranscript, 120); };

/* ================= loudness (−14 LUFS, the level TikTok / Reels / YouTube use) ================= */
async function measureLufs(a, ranges) {
  ensureAudio();
  const buf = await audioCtx.decodeAudioData(await (await fetch(a.url)).arrayBuffer());
  const sr = 24000, off = new OfflineAudioContext(1, Math.ceil(buf.duration * sr), sr), src = off.createBufferSource(); src.buffer = buf;
  const hs = off.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 1500; hs.gain.value = 4;
  const hp = off.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 60; hp.Q.value = .5;
  src.connect(hs); hs.connect(hp); hp.connect(off.destination); src.start();
  const k = (await off.startRendering()).getChannelData(0), blk = Math.round(sr * .4), step = Math.round(sr * .1), ms = [];
  let peak = 0; for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (const [i0, i1] of ranges) for (let i = Math.floor(i0 * buf.sampleRate); i < Math.min(d.length, i1 * buf.sampleRate); i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; } }
  for (const [t0, t1] of ranges) for (let i = Math.floor(t0 * sr); i + blk <= Math.min(k.length, t1 * sr); i += step) { let s = 0; for (let j = i; j < i + blk; j++) s += k[j] * k[j]; ms.push(s / blk); }
  const L = m => -.691 + 10 * Math.log10(m + 1e-12);
  let g = ms.filter(m => L(m) > -70); if (!g.length) return { lufs: -70, peak };
  const rel = L(g.reduce((s, m) => s + m, 0) / g.length) - 10; g = g.filter(m => L(m) > rel);
  return { lufs: L(g.reduce((s, m) => s + m, 0) / g.length), peak };
}
async function normalizeLoudness(target = -14) {
  const ids = [...new Set(S.clips.map(c => c.asset))].filter(id => assets[id] && assets[id].url && assets[id].type !== 'image');
  if (!ids.length) return 'No clips with sound.';
  busy('Measuring loudness…'); snap(true); const rep = [];
  try {
    for (const id of ids) {
      const cl = S.clips.filter(c => c.asset === id && !c.freeze), m = await measureLufs(assets[id], cl.map(c => [c.in, c.out]));
      if (m.lufs <= -60) continue;
      const g = clamp(target - m.lufs, -12, 20); cl.forEach(c => { c.normGain = +g.toFixed(1); c.limit = true; });
      rep.push(`${assets[id].name}: ${m.lufs.toFixed(1)} → ${target} LUFS`);
    }
    S.audio.forEach(x => { if (x.duck == null || !x.duck) x.duck = .5; });
    busy(false); renderAll(); save();
    return rep.length ? `Loudness set (${rep.join('; ')}). A limiter stops it clipping.` : 'No speech/sound found to measure.';
  } catch (e) { busy(false); return 'Loudness failed: ' + e.message; }
}

/* ================= one-click first draft ================= */
async function firstDraft() {
  if (!S.clips.length) return 'Import a talking clip first.';
  const log = [];
  if (!txWords().length) {
    status('First draft: making captions…'); await autoCaptions();
  }
  if (txWords().length) {
    const r1 = removeRanges([...fillerRanges(localStorage.getItem('pcam.softFill') === '1'), ...pauseRanges(.5)], 'Cut fillers + pauses'); log.push(r1);
  } else {
    // offline / no speech AI: cut silences by sound level instead
    for (const id of [...new Set(S.clips.map(c => c.asset))]) { const c = S.clips.find(x => x.asset === id); if (!c || assets[id].type === 'image') continue; sel = { kind: 'clip', id: c.id }; await cutSilences(); }
    sel = null; log.push('cut silences');
  }
  layout(); snap(true);
  S.clips.forEach((c, i) => { if (!(c.kf && c.kf.zoom) && (c.zoom || 1) <= 1.2) c.zoom = i % 2 ? 1.15 : 1; });
  log.push('punch-in zoom on every other cut');
  // whoosh only where the shot really changes (a different file), not on every jump cut
  if (typeof addSfx === 'function') { const pts = []; S.clips.forEach((c, i) => { if (i && c.asset !== S.clips[i - 1].asset) pts.push(c._s - .25); }); for (const t of pts) await addSfx('Whoosh', Math.max(0, t)); if (pts.length) log.push(`${pts.length} whoosh${pts.length > 1 ? 'es' : ''} on scene changes`); }
  const music = S.audio.filter(x => assets[x.asset] && audLen(x) > 8);
  music.forEach(x => { x.duck = .7; x.volume = Math.min(x.volume ?? 1, .45); }); if (music.length) log.push('music ducked under speech');
  log.push(await normalizeLoudness());
  renderAll(); save();
  return 'First draft done: ' + log.join(' · ') + (music.length ? '' : ' — add music with ♪ Music if you want it.');
}

/* ================= share / save to Photos after export ================= */
let lastExport = null;
document.body.insertAdjacentHTML('beforeend', '<div id="toast"><span id="toastT"></span><button class="small acc" id="toastGo"></button><button class="small" id="toastX">✕</button></div>');
function toast(text, btn, fn) { $('#toastT').textContent = text; $('#toastGo').textContent = btn; $('#toastGo').style.display = btn ? '' : 'none'; $('#toastGo').onclick = fn; $('#toast').classList.add('on'); }
$('#toastX').onclick = () => $('#toast').classList.remove('on');
async function shareFile(file) {
  try { await navigator.share({ files: [file], title: 'PCAM video' }); $('#toast').classList.remove('on'); }
  catch (e) { if (e.name !== 'AbortError') status('Share failed: ' + e.message); }
}
HOOKS.exported.push((blob, name) => {
  lastExport = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [lastExport] })) toast('Video ready.', 'Share / Save to Photos', () => shareFile(lastExport));
  else toast(`Saved to Downloads as ${name}.`, '', null);
});

/* ================= keep imported clips on this device ================= */
let mediaDb = null;
const mdb = () => mediaDb || (mediaDb = new Promise((res, rej) => { const r = indexedDB.open('pcam-media', 1); r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
const mReq = (mode, fn) => mdb().then(d => new Promise((res, rej) => { const t = d.transaction('files', mode), q = fn(t.objectStore('files')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('aborted')); }));
const isPhone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// phones: copying a big video into browser storage can crash Safari's tab, so only small files are kept automatically
const KEEP_MAX = isPhone ? 150e6 : 2e9;
const keepMedia = () => localStorage.getItem('pcam.keepMedia') !== '0';
async function storeMedia(a) {
  if (!keepMedia() || !a.file || a._stored) return;
  if (a.size > KEEP_MAX) { if (!a._keepWarned) { a._keepWarned = true; setTimeout(() => status(`${a.name} is ready. It's too big to keep on this ${isPhone ? 'phone' : 'device'} (${(a.size / 1e6).toFixed(0)} MB), so after closing PCAM you'll re-import it.`), 1500); } return; }
  a._stored = true;
  try {
    // don't let one huge 4K file fill the phone: keep it only if it fits comfortably
    if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); if (e.quota && a.size > (e.quota - e.usage) * .5) { a._stored = false; status(`${a.name} is too big to keep on this device (${(a.size / 1e9).toFixed(1)} GB) — it works now, but you'll re-import it after closing.`); return; } }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); await mReq('readwrite', s => s.put({ id: a.id, name: a.name, size: a.size, type: a.type, blob: a.file })); }
  catch (e) { a._stored = false; console.warn(e); status(`Couldn't keep ${a.name} on this device (${e.name === 'QuotaExceededError' ? 'storage full' : e.message}) — you'll need to re-import it after a reload.`); }
}
const _readyM = ready;
ready = function (a, autoAdd) { const r = _readyM(a, autoAdd); setTimeout(() => storeMedia(a), 4000); return r; };   // after the clip is on screen
async function relinkStored() {
  const miss = Object.values(assets).filter(a => a.missing); if (!miss.length) return 0;
  let n = 0;
  for (const a of miss) {
    let rec = null; try { rec = await mReq('readonly', s => s.get(a.id)); } catch (e) { }
    if (!rec) try { const all = await mReq('readonly', s => s.getAll()); rec = all.find(r => r.name === a.name && r.size === a.size); } catch (e) { }
    if (!rec || !rec.blob) continue;
    const f = rec.blob instanceof File ? rec.blob : new File([rec.blob], rec.name, { type: rec.blob.type });
    a.missing = false; a.file = f; a.url = URL.createObjectURL(f); a._stored = rec.id === a.id; loadAssetEl(a, false); n++;
  }
  if (n) status(`Reopened ${n} file${n > 1 ? 's' : ''} saved on this device.`);
  return n;
}
const _alM = afterLoad;
afterLoad = function () { _alM(); relinkStored(); };
relinkStored();
const usedIds = () => new Set([...S.clips.map(c => c.asset), ...S.audio.map(x => x.asset), ...S.layers.map(y => y.asset)].filter(Boolean));
async function clearMedia(unusedOnly) {
  const all = await mReq('readonly', s => s.getAll()), used = usedIds();
  const doomed = all.filter(r => !unusedOnly || !used.has(String(r.id).split('~')[0]));
  await mReq('readwrite', s => doomed.forEach(r => s.delete(r.id)));
  Object.values(assets).forEach(a => { if (doomed.some(r => r.id === a.id)) a._stored = false; });
  renderInspector(); return `Freed ${(doomed.reduce((s, r) => s + (r.size || 0), 0) / 1e6).toFixed(0)} MB.`;
}
async function storageText() {
  try { const e = await navigator.storage.estimate(); return `${(e.usage / 1e6).toFixed(0)} MB used of ${(e.quota / 1e9).toFixed(1)} GB available`; } catch (e) { return ''; }
}

/* ================= cover / thumbnail ================= */
function wrapLines(x, text, maxW) { const out = []; for (const para of text.split('\n')) { let cur = ''; for (const w of para.split(/\s+/).filter(Boolean)) { const t = cur ? cur + ' ' + w : w; if (cur && x.measureText(t).width > maxW) { out.push(cur); cur = w; } else cur = t; } out.push(cur); } return out; }
async function saveCover(headline) {
  if (!S.clips.length) return 'Nothing to make a cover from yet.';
  stop(); exporting = true; resize(); await frameAt(T); await new Promise(r => setTimeout(r, 120)); draw();
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.drawImage(draft, 0, 0);
  exporting = false; resize(); draw();
  headline = (headline ?? ($('#coverTxt') ? $('#coverTxt').value : '')).trim();
  if (headline) {
    const size = Math.round(W * .12); x.font = `${size}px Anton`; x.textAlign = 'center'; x.lineJoin = 'round';
    const lines = wrapLines(x, headline.toUpperCase(), W * .86), lh = size * 1.08, y0 = H * .78 - (lines.length - 1) * lh / 2;
    const g = x.createLinearGradient(0, H * .5, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.65)'); x.fillStyle = g; x.fillRect(0, H * .5, W, H * .5);
    lines.forEach((l, i) => { x.lineWidth = size * .16; x.strokeStyle = '#000'; x.strokeText(l, W / 2, y0 + i * lh); x.fillStyle = i === lines.length - 1 && lines.length > 1 ? '#ffd23d' : '#fff'; x.fillText(l, W / 2, y0 + i * lh); });
  }
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .93)), name = `pcam-cover-${Date.now() % 1e6}.jpg`, file = new File([blob], name, { type: 'image/jpeg' });
  download(blob, name);
  if (navigator.canShare && navigator.canShare({ files: [file] })) toast('Cover saved.', 'Share / Save to Photos', () => shareFile(file));
  return `Cover saved (${cv.width}×${cv.height}) from ${fmt(T)}.`;
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }

/* ================= SRT export ================= */
function exportSrt() {
  const list = (S.texts.some(x => x.auto) ? S.texts.filter(x => x.auto) : S.texts).slice().sort((a, b) => a.start - b.start);
  if (!list.length) return 'No captions or text to export.';
  const ts = t => { const ms = Math.round(t * 1000), h = Math.floor(ms / 36e5), m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  const srt = list.map((L, i) => `${i + 1}\n${ts(L.start)} --> ${ts(L.end)}\n${L.text}\n`).join('\n');
  download(new Blob([srt], { type: 'text/plain' }), 'pcam-captions.srt'); return `Exported ${list.length} captions as .srt.`;
}

/* ================= audio-only export (offline mixdown, with effects) ================= */
const decoded = {};
async function decodeAsset(a) { if (decoded[a.url]) return decoded[a.url]; ensureAudio(); return decoded[a.url] = await audioCtx.decodeAudioData(await (await fetch(a.url)).arrayBuffer()); }
function wavStereo(buf) {
  const n = buf.length, ch = Math.min(2, buf.numberOfChannels), ab = new ArrayBuffer(44 + n * ch * 2), v = new DataView(ab), sr = buf.sampleRate;
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * ch * 2, true);
  const d = [...Array(ch)].map((_, c) => buf.getChannelData(c)); let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { v.setInt16(o, clamp(d[c][i], -1, 1) * 32767, true); o += 2; }
  return new Blob([ab], { type: 'audio/wav' });
}
async function mixdown() {
  layout(); const len = total(); if (!len) throw new Error('nothing on the timeline');
  const sr = 44100, off = new OfflineAudioContext(2, Math.ceil(len * sr) + sr, sr), real = audioCtx;
  const node = (item, startAt) => { audioCtx = off; const ch = HOOKS.audioChain ? HOOKS.audioChain() : null; audioCtx = real; const g = off.createGain(); if (ch) { ch.set(item); ch.output.connect(g); } g.connect(off.destination); return { input: ch ? ch.input : g, g }; };
  const tm = k => S.tracks[k] && S.tracks[k].mute;
  for (const c of S.clips) {
    const a = assets[c.asset]; if (!a || !a.url || a.type === 'image' || c.freeze || c.mute || tm('video')) continue;
    let buf; try { buf = await decodeAsset(a); } catch (e) { continue; }
    if (c.reverse) { const rb = off.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate); for (let k = 0; k < buf.numberOfChannels; k++) { const s = buf.getChannelData(k), d = rb.getChannelData(k); for (let i = 0; i < s.length; i++) d[i] = s[s.length - 1 - i]; } buf = rb; }
    const src = off.createBufferSource(); src.buffer = buf; const L = clipLen(c); src.playbackRate.value = (c.out - c.in) / L;
    const { input, g } = node(c); g.gain.value = c.volume ?? 1; src.connect(input);
    src.start(c._s, c.reverse ? buf.duration - c.out : c.in, c.out - c.in);
  }
  const caps = S.texts.filter(x => x.auto);
  for (const x of S.audio) {
    const a = assets[x.asset]; if (!a || !a.url || x.mute || tm('audio')) continue;
    let buf; try { buf = await decodeAsset(a); } catch (e) { continue; }
    const src = off.createBufferSource(); src.buffer = buf; const { input, g } = node(x); src.connect(input);
    const v = x.volume ?? 1, d = audLen(x), gg = g.gain; gg.setValueAtTime(x.fadeIn ? 0 : v, x.start);
    if (x.fadeIn) gg.linearRampToValueAtTime(v, x.start + x.fadeIn);
    if (x.duck) for (const L of caps) { if (L.end < x.start || L.start > x.start + d) continue; gg.setTargetAtTime(v * (1 - x.duck), Math.max(x.start, L.start - .05), .05); gg.setTargetAtTime(v, L.end + .1, .15); }
    if (x.fadeOut) { gg.setValueAtTime(v, x.start + d - x.fadeOut); gg.linearRampToValueAtTime(0, x.start + d); }
    src.start(x.start, x.in, d);
  }
  for (const y of S.layers || []) {
    const a = assets[y.asset]; if (!a || !a.url || a.type !== 'video' || y.mute || tm('layer')) continue;
    let buf; try { buf = await decodeAsset(a); } catch (e) { continue; }
    const src = off.createBufferSource(); src.buffer = buf; src.playbackRate.value = y.speed || 1; const { input, g } = node(y); g.gain.value = y.volume ?? 1; src.connect(input);
    src.start(y.start, y.in || 0, (y.end - y.start) * (y.speed || 1));
  }
  const out = await off.startRendering();
  // trim the safety tail
  const n = Math.ceil(len * sr), tb = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr }); for (let k = 0; k < 2; k++) tb.copyToChannel(out.getChannelData(k).subarray(0, n), k);
  return tb;
}
async function exportAudio() {
  busy('Mixing audio…');
  try { const b = await mixdown(); download(wavStereo(b), 'pcam-audio.wav'); busy(false); return `Exported audio (${b.duration.toFixed(1)}s WAV).`; }
  catch (e) { busy(false); console.error(e); return 'Audio export failed: ' + e.message; }
}

/* ================= GIF export ================= */
function gifLzw(px, minCode) {
  const out = [], clear = 1 << minCode, eoi = clear + 1; let size = minCode + 1, next = eoi + 1, cur = 0, bits = 0, dict = new Map();
  const emit = c => { cur |= c << bits; bits += size; while (bits >= 8) { out.push(cur & 255); cur >>>= 8; bits -= 8; } };
  emit(clear); let prefix = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i], key = prefix * 256 + k, v = dict.get(key);
    if (v !== undefined) { prefix = v; continue; }
    emit(prefix);
    if (next === 4096) { emit(clear); dict = new Map(); size = minCode + 1; next = eoi + 1; }
    else { if (next >= (1 << size)) size++; dict.set(key, next++); }
    prefix = k;
  }
  emit(prefix); emit(eoi); if (bits > 0) out.push(cur & 255);
  return out;
}
function gifEncode(frames, w, h, delayCs) {
  const b = []; const u16 = v => b.push(v & 255, (v >> 8) & 255), str = s => [...s].forEach(c => b.push(c.charCodeAt(0)));
  str('GIF89a'); u16(w); u16(h); b.push(0xF7, 0, 0);
  for (let i = 0; i < 256; i++) { if (i < 252) { const r = Math.floor(i / 42), g = Math.floor(i / 6) % 7, bl = i % 6; b.push(Math.round(r * 51), Math.round(g * 42.5), Math.round(bl * 51)); } else b.push(0, 0, 0); }
  b.push(0x21, 0xFF, 11); str('NETSCAPE2.0'); b.push(3, 1, 0, 0, 0);
  for (const px of frames) {
    b.push(0x21, 0xF9, 4, 0); u16(delayCs); b.push(0, 0);
    b.push(0x2C); u16(0); u16(0); u16(w); u16(h); b.push(0, 8);
    const data = gifLzw(px, 8); for (let i = 0; i < data.length; i += 255) { const n = Math.min(255, data.length - i); b.push(n); for (let j = 0; j < n; j++) b.push(data[i + j]); } b.push(0);
  }
  b.push(0x3B); return new Blob([new Uint8Array(b)], { type: 'image/gif' });
}
async function exportGif(from = 0, to = null, fps = 12) {
  layout(); to = Math.min(to ?? total(), from + 15); if (to - from < .2) return 'Nothing to export.';
  stop(); const w = 320, h = Math.round(320 * H / W / 2) * 2, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true });
  const frames = [], n = Math.ceil((to - from) * fps), bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  try {
    for (let i = 0; i < n; i++) {
      busy(`Making GIF… ${Math.round(i / n * 100)}%`);
      await frameAt(from + i / fps); x.drawImage(draft, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, px = new Uint8Array(w * h);
      for (let p = 0, q = 0; q < px.length; p += 4, q++) { const t = (bayer[(q % w & 3) + ((Math.floor(q / w) & 3) << 2)] / 16 - .5); const r = clamp(Math.round(d[p] / 51 + t), 0, 5), g = clamp(Math.round(d[p + 1] / 42.5 + t), 0, 6), bl = clamp(Math.round(d[p + 2] / 51 + t), 0, 5); px[q] = r * 42 + g * 6 + bl; }
      frames.push(px);
    }
    busy('Encoding GIF…'); await new Promise(r => setTimeout(r, 20));
    const blob = gifEncode(frames, w, h, Math.round(100 / fps)); busy(false); seek(from);
    download(blob, 'pcam.gif'); return `Exported GIF (${(to - from).toFixed(1)}s, ${(blob.size / 1e6).toFixed(1)} MB${total() - from > 15 ? ', first 15s' : ''}).`;
  } catch (e) { busy(false); return 'GIF failed: ' + e.message; }
}

/* ================= stock videos + photos (Pexels, free key) ================= */
let stockRes = [], stockKind = localStorage.getItem('pcam.stockKind') || 'videos';
$('#bin').insertAdjacentHTML('afterend', `<h3 id="stockHead">Stock footage <span class="hint">— free, from Pexels</span></h3>
  <div class="row"><input type="text" id="stockQ" placeholder="e.g. city night, coffee, ocean"><button class="small" id="stockGo">Search</button></div>
  <div class="chips" style="margin:4px 0"><span class="chip ${stockKind === 'videos' ? 'on' : ''}" data-sk="videos">Videos</span><span class="chip ${stockKind === 'photos' ? 'on' : ''}" data-sk="photos">Photos</span><span class="chip" id="stockKey" title="Your free Pexels API key">🔑 key</span></div>
  <div id="stockList" class="stockgrid"></div>`);
document.querySelectorAll('[data-sk]').forEach(c => c.onclick = () => { stockKind = c.dataset.sk; localStorage.setItem('pcam.stockKind', stockKind); document.querySelectorAll('[data-sk]').forEach(x => x.classList.toggle('on', x === c)); if ($('#stockQ').value) stockSearch(); });
$('#stockKey').onclick = () => { const k = prompt('Paste your free Pexels API key (get one at pexels.com/api — takes a minute). It stays on this device.', localStorage.getItem('pcam.pxKey') || ''); if (k != null) localStorage.setItem('pcam.pxKey', k.trim()); };
$('#stockGo').onclick = () => stockSearch();
$('#stockQ').onkeydown = e => { if (e.key === 'Enter') stockSearch(); };
async function stockSearch(q) {
  q = (q ?? $('#stockQ').value).trim(); if (!q) return 'Type what you are looking for.';
  $('#stockQ').value = q;
  const key = localStorage.getItem('pcam.pxKey'); if (!key) { $('#stockKey').click(); if (!localStorage.getItem('pcam.pxKey')) return 'Stock needs a free Pexels key — tap 🔑 key.'; }
  const portrait = S.aspect === '9:16' || S.aspect === '4:5' ? '&orientation=portrait' : S.aspect === '16:9' ? '&orientation=landscape' : '';
  $('#stockList').innerHTML = '<div class="hint">Searching…</div>';
  try {
    const r = await fetch(`https://api.pexels.com/${stockKind === 'videos' ? 'videos/' : 'v1/'}search?query=${encodeURIComponent(q)}&per_page=18${portrait}`, { headers: { Authorization: localStorage.getItem('pcam.pxKey') } });
    if (r.status === 401 || r.status === 403) throw new Error('the key was refused — check it (🔑 key)');
    if (!r.ok) throw new Error('Pexels said ' + r.status);
    const j = await r.json(); stockRes = stockKind === 'videos' ? j.videos || [] : j.photos || [];
    renderStock(); return `${stockRes.length} results for “${q}”.`;
  } catch (e) { $('#stockList').innerHTML = `<div class="hint">Search failed: ${e.message}${navigator.onLine ? '' : ' (you are offline)'}</div>`; return 'Stock search failed: ' + e.message; }
}
function renderStock() {
  const el = $('#stockList');
  if (!stockRes.length) { el.innerHTML = '<div class="hint">Nothing found.</div>'; return; }
  el.innerHTML = stockRes.map((it, i) => `<div class="stk" data-si="${i}"><img loading="lazy" src="${stockKind === 'videos' ? it.image : it.src.small}" alt="">${stockKind === 'videos' ? `<span>${it.duration}s</span>` : ''}<div class="stkb"><button class="small" data-sa="clip">+ Clip</button><button class="small" data-sa="layer">+ B-roll</button></div></div>`).join('');
  el.querySelectorAll('[data-sa]').forEach(bt => bt.onclick = e => { e.stopPropagation(); addStock(stockRes[+bt.closest('.stk').dataset.si], bt.dataset.sa); });
}
async function addStock(it, how) {
  let url, name;
  if (stockKind === 'videos') {
    const files = (it.video_files || []).filter(f => f.file_type === 'video/mp4' && f.width && f.height).sort((a, b) => Math.abs(Math.max(a.width, a.height) - 1920) - Math.abs(Math.max(b.width, b.height) - 1920));
    if (!files.length) return status('No MP4 for that one.'); url = files[0].link; name = `pexels-${it.id}.mp4`;
  } else { url = it.src.large2x || it.src.original; name = `pexels-${it.id}.jpg`; }
  busy('Downloading from Pexels…');
  try {
    const r = await fetch(url); if (!r.ok) throw new Error('download ' + r.status); const blob = await r.blob();
    addFiles([new File([blob], name, { type: blob.type || (stockKind === 'videos' ? 'video/mp4' : 'image/jpeg') })], how === 'layer' ? { asLayer: true, start: T } : {});
    const who = stockKind === 'videos' ? it.user && it.user.name : it.photographer;
    if (who && !S.notes.some(n => n.text.includes(`${it.id}`))) S.notes.push({ id: uid(), t: 0, text: `Stock ${stockKind === 'videos' ? 'video' : 'photo'} by ${who} on Pexels (#${it.id}) — credit is optional but nice.`, done: false });
    busy(false); status(how === 'layer' ? 'B-roll added as a full-screen layer at the playhead.' : 'Stock clip added to the end of the video.');
    if (how === 'layer') { const fix = () => { const y = S.layers.find(l => assets[l.asset] && assets[l.asset].name === name); if (!y) return setTimeout(fix, 300); if (typeof placeLayer === 'function') placeLayer(y, 'Full frame'); else Object.assign(y, { x: .5, y: .5, scale: 1 }); y.mask = 'none'; y.radius = 0; y.border = 0; y.shadow = 0; renderAll(); save(); }; fix(); }
  } catch (e) { busy(false); status(`Couldn't download it (${e.message}). Open pexels.com, download it, then import the file.`); }
}

/* ================= touch editing: pinch to zoom the timeline, long-press menu ================= */
const tls = $('#tlscroll'); let pinch = null;
tls.addEventListener('touchstart', e => { if (e.touches.length === 2) { const [a, b] = e.touches; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), pps, sx: tls.scrollLeft, cx: (a.clientX + b.clientX) / 2 - tls.getBoundingClientRect().left - TLG }; } }, { passive: true });
tls.addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return; e.preventDefault();
  const [a, b] = e.touches, d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), tAt = (pinch.sx + pinch.cx) / pinch.pps;
  pps = clamp(pinch.pps * d / pinch.d, 10, 300); $('#zoom').value = pps; renderTimeline(); tls.scrollLeft = tAt * pps - pinch.cx;
}, { passive: false });
tls.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; });
document.body.insertAdjacentHTML('beforeend', '<div id="ctxMenu"></div>');
let lpTimer = null, lpPos = null;
tls.addEventListener('pointerdown', e => {
  if (!e.target.closest('.blk') || e.button > 0) return; lpPos = [e.clientX, e.clientY]; clearTimeout(lpTimer);
  lpTimer = setTimeout(() => { lpTimer = null; if (sel) showCtx(lpPos[0], lpPos[1]); }, 550);
}, true);
tls.addEventListener('pointermove', e => { if (lpTimer && lpPos && Math.hypot(e.clientX - lpPos[0], e.clientY - lpPos[1]) > 8) { clearTimeout(lpTimer); lpTimer = null; } }, true);
tls.addEventListener('pointerup', () => { clearTimeout(lpTimer); lpTimer = null; }, true);
tls.addEventListener('contextmenu', e => { const b = e.target.closest('.blk'); if (!b || !sel) return; e.preventDefault(); showCtx(e.clientX, e.clientY); });
function showCtx(x, y) {
  const m = $('#ctxMenu'), k = sel.kind, o = findSel(); if (!o) return;
  const items = [['Split at playhead', () => split()], ['Duplicate', () => { copyItem(); if (k !== 'clip') { const keep = T; seek(k === 'clip' ? o._e : o.end); pasteItem(); seek(keep); } else { snap(true); S.clips.splice(S.clips.indexOf(o) + 1, 0, { ...JSON.parse(JSON.stringify(o)), id: uid() }); renderAll(); save(); } }], ['Copy', copyItem], ['Paste here', pasteItem]];
  if (k === 'clip') items.push(['Copy attributes', () => { clipAttrs = {}; ATTR_KEYS.forEach(q => { if (o[q] !== undefined) clipAttrs[q] = JSON.parse(JSON.stringify(o[q])); }); status('Attributes copied.'); }], ['Paste attributes', pasteAttrs], ['Freeze frame here', freezeFrame], [o.reverse ? 'Play forwards' : 'Reverse', () => { snap(true); o.reverse = !o.reverse; renderAll(); save(); }], ['Follow face (reframe)', () => autoReframe([o]).then(status)]);
  if (k === 'aud') items.push(['Detect beats', () => runBeats().then(status)]);
  if (k === 'clip' || k === 'aud') items.unshift(['Rename', () => renameItem(o)]);
  items.push(['Delete', () => del()]);
  m.innerHTML = items.map(([l], i) => `<button data-ci="${i}" ${l === 'Delete' ? 'class="danger"' : ''}>${l}</button>`).join('');
  m.style.display = 'flex'; const r = m.getBoundingClientRect();
  m.style.left = clamp(x, 6, innerWidth - r.width - 6) + 'px'; m.style.top = clamp(y - r.height - 10, 6, innerHeight - r.height - 6) + 'px';
  m.querySelectorAll('button').forEach(b => b.onclick = () => { m.style.display = 'none'; items[+b.dataset.ci][1](); });
  if (navigator.vibrate) navigator.vibrate(12);
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('#ctxMenu')) $('#ctxMenu').style.display = 'none'; });

/* ================= panel: “Whole video” extras ================= */
const _riMore = renderInspector;
renderInspector = function () {
  _riMore();
  if (findSel()) return;
  const el = $('#inspector'), anchor = [...el.querySelectorAll('h3')].find(h => h.textContent === 'Export');
  if (!anchor) return;
  anchor.insertAdjacentHTML('beforebegin', `<h3 id="draftHead">One-click edit</h3>
    <div class="row"><button class="small acc" id="bDraft">✦ Make first draft</button><button class="small" id="bLoud" title="Sets speech to −14 LUFS, the level TikTok, Reels and YouTube play at">Fix loudness</button></div>
    <div class="hint" style="margin-bottom:10px">Draft = captions, cut ums and pauses, punch-in zooms, music ducking, loudness. Undo if you don't like it.</div>
    <h3>Cover image</h3>
    <div class="row"><input type="text" id="coverTxt" placeholder="Big headline (optional)"><button class="small" id="bCover">Save cover</button></div>
    <div class="hint" style="margin-bottom:10px">Uses the frame at the playhead.</div>`);
  anchor.insertAdjacentHTML('afterend', `<div class="row" style="flex-wrap:wrap"><button class="small" id="bSrt">Captions .srt</button><button class="small" id="bGif">GIF (≤15s)</button><button class="small" id="bWav">Audio only</button>${lastExport && navigator.canShare && navigator.canShare({ files: [lastExport] }) ? '<button class="small" id="bShare">Share last export</button>' : ''}</div>`);
  el.insertAdjacentHTML('beforeend', `<h3>On this device</h3>
    ${field('Keep clips', `<input type="checkbox" id="keepM" ${keepMedia() ? 'checked' : ''}> <span class="hint">reopen without re-importing</span>`)}
    <div class="hint" id="storeTxt" style="margin:2px 0 6px"></div>
    <div class="row"><button class="small" id="bClrU">Free unused</button><button class="small" id="bClrA">Remove all kept clips</button></div>`);
  storageText().then(t => { const s = $('#storeTxt'); if (s) s.textContent = t; });
  $('#bDraft').onclick = () => firstDraft().then(status);
  $('#bLoud').onclick = () => normalizeLoudness().then(status);
  $('#bCover').onclick = () => saveCover().then(status);
  $('#bSrt').onclick = () => status(exportSrt());
  $('#bGif').onclick = () => exportGif().then(status);
  $('#bWav').onclick = () => exportAudio().then(status);
  if ($('#bShare')) $('#bShare').onclick = () => shareFile(lastExport);
  $('#keepM').onchange = e => { localStorage.setItem('pcam.keepMedia', e.target.checked ? '1' : '0'); if (e.target.checked) Object.values(assets).forEach(storeMedia); };
  $('#bClrU').onclick = () => clearMedia(true).then(status);
  $('#bClrA').onclick = () => { if (confirm('Remove every clip kept on this device? Projects will need the files re-imported.')) clearMedia(false).then(status); };
};

/* ================= commands ================= */
const report = p => { p.then(r => { status(r); cmdLog.unshift({ q: '', a: r, ok: true }); renderCmdLog(); }); };
CMDS.unshift(
  [/^(make (a |the )?)?(first draft|auto ?edit|edit (it|this) for me|rough cut)$/, () => { report(firstDraft()); return 'Making a first draft…'; }],
  [/^(remove|cut|delete) (all )?(the )?(filler words?|fillers|ums?( and uhs?)?|uhs?)$/, () => removeFillers()],
  [/^(remove|cut|delete) (all )?(the )?(pauses|gaps|dead air)$/, () => removePauses()],
  [/^(cut|delete|remove) (the )?words? ["“](.+)["”]$/, (m, t, raw) => {
    const q = raw.match(/["“](.+)["”]/)[1].toLowerCase().split(/\s+/).map(normW), ws = txWords(), rs = [];
    for (let i = 0; i + q.length <= ws.length; i++) if (q.every((x, j) => normW(ws[i + j].w) === x)) rs.push([wordCut(ws, i)[0], wordCut(ws, i + q.length - 1)[1]]);
    return rs.length ? removeRanges(rs, `Cut “${q.join(' ')}”`) : `Couldn't find “${q.join(' ')}” in the transcript.`;
  }],
  [/^(normali[sz]e|fix|level) (the )?(audio|loudness|volume|sound)$|^loudness$/, () => { report(normalizeLoudness()); return 'Measuring loudness…'; }],
  [/^(export|save|download) (the )?(srt|subtitles|captions)( file)?$/, () => exportSrt()],
  [/^(export|save|make) (an? )?gif$/, () => { report(exportGif()); return 'Making a GIF…'; }],
  [/^(export|save|download) (the )?(audio|sound|wav|mp3)( only)?$/, () => { report(exportAudio()); return 'Mixing audio…'; }],
  [/^(save|make|export) (a |the )?(cover|thumbnail)( (with|saying|text)? ?(.+))?$/, (m, t, raw) => { const hl = (raw.match(/(?:cover|thumbnail)\s+(?:with |saying |text )?(.+)$/i) || [])[1]; report(saveCover(hl || '')); return 'Saving cover…'; }],
  [/^(share|save to photos)$/, () => { if (!lastExport) return 'Export the video first.'; shareFile(lastExport); return 'Opening share…'; }],
  [/^(stock|b-?roll|find stock|search stock) (.+)$/, m => { report(stockSearch(m[2])); return 'Searching Pexels…'; }],
);
renderTranscript();
