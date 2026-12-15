/* PCAM — built-in sound effects.
   Every sound is synthesised on the device (Web Audio), so it works offline and is free to use anywhere. */
'use strict';

const SR = 44100;
function noiseBuf(ctx, dur) { const b = ctx.createBuffer(1, Math.ceil(dur * SR), SR), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
function noise(ctx, dur, t0 = 0) { const s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx, dur); s.start(t0); return s; }
function env(ctx, pts) { const g = ctx.createGain(); g.gain.setValueAtTime(pts[0][1], 0); for (const [t, v, exp] of pts.slice(1)) exp ? g.gain.exponentialRampToValueAtTime(Math.max(v, 1e-4), t) : g.gain.linearRampToValueAtTime(v, t); return g; }
function osc(ctx, type, f0, f1, t0, t1, exp = true) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1 !== f0) exp ? o.frequency.exponentialRampToValueAtTime(f1, t1) : o.frequency.linearRampToValueAtTime(f1, t1); o.start(t0); o.stop(t1); return o; }
function filt(ctx, type, f, q = 1) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };

const SFX = {
  'Whoosh': [0.7, (c, out) => { const f = filt(c, 'bandpass', 300, 1.2); f.frequency.setValueAtTime(250, 0); f.frequency.exponentialRampToValueAtTime(3200, .35); f.frequency.exponentialRampToValueAtTime(500, .7); chain(noise(c, .7), f, env(c, [[0, 0], [.33, 1], [.7, 0]]), out); }],
  'Swoosh': [0.35, (c, out) => { const f = filt(c, 'bandpass', 800, 2); f.frequency.setValueAtTime(800, 0); f.frequency.exponentialRampToValueAtTime(6000, .3); chain(noise(c, .35), f, env(c, [[0, 0], [.08, 1], [.35, 0]]), out); }],
  'Riser': [2.5, (c, out) => {
    const f = filt(c, 'bandpass', 400, 3); f.frequency.setValueAtTime(300, 0); f.frequency.exponentialRampToValueAtTime(7000, 2.5);
    chain(noise(c, 2.5), f, env(c, [[0, 0], [2.4, .9], [2.5, 0]]), out);
    chain(osc(c, 'sawtooth', 110, 880, 0, 2.5), filt(c, 'lowpass', 2500), env(c, [[0, 0], [2.4, .25], [2.5, 0]]), out);
  }],
  'Boom': [1.6, (c, out) => { chain(osc(c, 'sine', 140, 32, 0, 1.4), env(c, [[0, 1], [1.6, .001, 1]]), out); chain(noise(c, .2), filt(c, 'lowpass', 900), env(c, [[0, .8], [.2, .001, 1]]), out); }],
  'Impact': [0.7, (c, out) => { chain(osc(c, 'sine', 90, 40, 0, .6), env(c, [[0, 1], [.7, .001, 1]]), out); chain(noise(c, .4), filt(c, 'lowpass', 2500), env(c, [[0, 1], [.4, .001, 1]]), out); }],
  'Bass drop': [2.2, (c, out) => { chain(osc(c, 'sine', 220, 28, 0, 2), env(c, [[0, 0], [.05, 1], [2.2, .001, 1]]), out); chain(osc(c, 'square', 110, 28, 0, 2), filt(c, 'lowpass', 300), env(c, [[0, .4], [2.2, .001, 1]]), out); }],
  'Pop': [0.15, (c, out) => chain(osc(c, 'sine', 700, 140, 0, .12), env(c, [[0, 1], [.15, .001, 1]]), out)],
  'Click': [0.05, (c, out) => chain(noise(c, .05), filt(c, 'highpass', 2000), env(c, [[0, 1], [.03, .001, 1]]), out)],
  'Ding': [1.4, (c, out) => { for (const [f, v] of [[1320, .6], [2640, .25], [3960, .1]]) chain(osc(c, 'sine', f, f, 0, 1.4), env(c, [[0, v], [1.4, .001, 1]]), out); }],
  'Notification': [0.45, (c, out) => { chain(osc(c, 'sine', 880, 880, 0, .15), env(c, [[0, .7], [.15, .001, 1]]), out); const o = osc(c, 'sine', 1320, 1320, .15, .45); chain(o, env(c, [[0, 0], [.15, 0], [.151, .7], [.45, .001, 1]]), out); }],
  'Camera shutter': [0.25, (c, out) => { for (const t of [0, .08]) chain(noise(c, .06, t), filt(c, 'bandpass', 3500, .8), env(c, [[0, 0], [t, 0], [t + .002, 1], [t + .06, .001, 1]]), out); }],
  'Glitch': [0.5, (c, out) => { const o = c.createOscillator(); o.type = 'square'; for (let t = 0; t < .5; t += .03) o.frequency.setValueAtTime(80 + Math.random() * 1600, t); o.start(0); o.stop(.5); chain(o, env(c, [[0, .35], [.45, .35], [.5, 0]]), out); chain(noise(c, .5), filt(c, 'highpass', 4000), env(c, [[0, .2], [.5, 0]]), out); }],
  'Typing': [1.2, (c, out) => { let t = .02; while (t < 1.1) { chain(noise(c, .03, t), filt(c, 'bandpass', 2500 + Math.random() * 1500, 2), env(c, [[0, 0], [t, 0], [t + .002, .9], [t + .03, .001, 1]]), out); t += .06 + Math.random() * .1; } }],
  'Record scratch': [0.6, (c, out) => { const f = filt(c, 'bandpass', 1200, 4); for (let t = 0; t < .6; t += .1) f.frequency.setValueAtTime(t % .2 < .1 ? 600 : 2200, t); chain(noise(c, .6), f, env(c, [[0, 1], [.6, .001, 1]]), out); chain(osc(c, 'sawtooth', 400, 60, 0, .6), filt(c, 'lowpass', 1200), env(c, [[0, .3], [.6, .001, 1]]), out); }],
  'Error buzz': [0.45, (c, out) => chain(osc(c, 'square', 110, 105, 0, .45, false), filt(c, 'lowpass', 1200), env(c, [[0, .5], [.4, .5], [.45, 0]]), out)],
  'Coin': [0.4, (c, out) => { chain(osc(c, 'square', 988, 988, 0, .08), env(c, [[0, .3], [.08, .3]]), out); chain(osc(c, 'square', 1319, 1319, .08, .4), env(c, [[0, 0], [.08, 0], [.081, .3], [.4, .001, 1]]), out); }],
  'Heartbeat': [1.0, (c, out) => { for (const t of [0, .22]) chain(osc(c, 'sine', 70, 40, t, t + .2), env(c, [[0, 0], [t, 0], [t + .01, 1], [t + .2, .001, 1]]), out); }],
  'Tick tock': [2.0, (c, out) => { for (let i = 0; i < 4; i++) { const t = i * .5, f = i % 2 ? 1800 : 2400; chain(noise(c, .03, t), filt(c, 'bandpass', f, 6), env(c, [[0, 0], [t, 0], [t + .002, 1], [t + .04, .001, 1]]), out); } }],
};
const SFX_KEYS = Object.keys(SFX);

/* ---------------- render to a WAV file ---------------- */
const sfxCache = {};
async function renderSfx(name) {
  if (sfxCache[name]) return sfxCache[name];
  const [dur, fn] = SFX[name];
  const ctx = new OfflineAudioContext(1, Math.ceil((dur + .05) * SR), SR);
  const master = ctx.createGain(); master.gain.value = .9;
  const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
  fn(ctx, master);
  return sfxCache[name] = await ctx.startRendering();
}
function wavFile(buf, name) {
  const d = buf.getChannelData(0), n = d.length, ab = new ArrayBuffer(44 + n * 2), v = new DataView(ab);
  const w = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, clamp(d[i], -1, 1) * 32767, true);
  return new File([ab], `SFX ${name}.wav`, { type: 'audio/wav' });
}
async function previewSfx(name) {
  ensureAudio(); const s = audioCtx.createBufferSource(); s.buffer = await renderSfx(name); s.connect(audioCtx.destination); s.start();
}
// add a sound effect to the audio track at time `at` (reuses the same file for repeats)
const pendingSfx = {};
async function addSfx(name, at = T, extra = {}) {
  const existing = Object.values(assets).find(a => a.name === `SFX ${name}.wav` && !a.missing && a.duration);
  if (existing) { const x = { ...newAud(existing, at), volume: .8, ...extra }; S.audio.push(x); return x; }
  if (!pendingSfx[name]) pendingSfx[name] = (async () => {
    const f = wavFile(await renderSfx(name), name);
    addFiles([f], { asAudio: true, start: at });
    // addFiles puts the first copy on the timeline itself; wait for the file to load
    await new Promise(r => { const iv = setInterval(() => { const a = Object.values(assets).find(a => a.name === f.name && a.duration); if (a) { clearInterval(iv); r(a); } }, 50); });
  })();
  await pendingSfx[name]; delete pendingSfx[name];
  const a = Object.values(assets).find(a => a.name === `SFX ${name}.wav`);
  const first = S.audio.find(x => x.asset === a.id && x.start === Math.max(0, at) && !x._sfxSeen);
  if (first) { first._sfxSeen = true; Object.assign(first, { volume: .8, ...extra }); return first; }
  const x = { ...newAud(a, at), volume: .8, ...extra }; S.audio.push(x); return x;
}
async function addSfxNow(name, at = T) { snap(true); await addSfx(name, at); renderAll(); save(); status(`Added ${name} at ${fmt(at)}.`); }

/* ---------------- automatic placement ---------------- */
async function autoSfx(kind, name) {
  layout();
  const times = kind === 'cuts' ? S.clips.slice(1).map(c => c._s - (/whoosh|swoosh/i.test(name) ? .3 : 0))
    : S.texts.filter(L => kind === 'captions' ? L.auto : !L.auto).map(L => L.start);
  snap(true);
  S.audio = S.audio.filter(x => x.autoSfx !== kind);
  if (!times.length) { renderAll(); save(); return kind === 'cuts' ? 'Need at least two clips (cuts) first.' : 'No text on the timeline yet.'; }
  for (const t of times) await addSfx(name, Math.max(0, t), { autoSfx: kind, volume: kind === 'captions' ? .35 : .8 });
  renderAll(); save();
  return `Added ${times.length} × ${name} on every ${kind === 'cuts' ? 'cut' : kind === 'captions' ? 'caption' : 'text'}.`;
}
function removeSfx() { const n = S.audio.length; S.audio = S.audio.filter(x => !(assets[x.asset]?.name || '').startsWith('SFX ')); renderAll(); save(); return `Removed ${n - S.audio.length} sound effects.`; }

/* ---------------- my library (offline, IndexedDB) ---------------- */
let libDb = null;
function lib() {
  if (libDb) return libDb;
  return libDb = new Promise((res, rej) => { const r = indexedDB.open('pcam-sfx', 1); r.onupgradeneeded = () => r.result.createObjectStore('sounds', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function libAll() { const db = await lib(); return new Promise(r => { const q = db.transaction('sounds').objectStore('sounds').getAll(); q.onsuccess = () => r(q.result.sort((a, b) => b.added - a.added)); q.onerror = () => r([]); }); }
async function libPut(item) { const db = await lib(); return new Promise(r => { const t = db.transaction('sounds', 'readwrite'); t.objectStore('sounds').put(item); t.oncomplete = r; t.onerror = r; }); }
async function libDel(id) { const db = await lib(); return new Promise(r => { const t = db.transaction('sounds', 'readwrite'); t.objectStore('sounds').delete(id); t.oncomplete = r; }); }
const libFileName = it => it.name.replace(/[\\/:*?"<>|]/g, '') + (it.ext || '.mp3');
// add a library sound at the playhead (reuses an already-loaded file of the same name)
async function addLibSound(it, at = T) {
  const fname = libFileName(it);
  const have = Object.values(assets).find(a => a.name === fname && !a.missing && a.duration);
  snap(true);
  if (have) S.audio.push({ ...newAud(have, at), volume: .8 });
  else addFiles([new File([it.blob], fname, { type: it.blob.type || 'audio/mpeg' })], { asAudio: true, start: at });
  if (it.license && !/zero|cc0|creative commons 0/i.test(it.license) && !S.notes.some(n => n.text.includes(it.name))) {
    S.notes.push({ id: uid(), t: 0, text: `Credit for sound: “${it.name}” by ${it.author} (Freesound, ${it.license}) — put this in your caption/description.`, done: false });
  }
  renderAll(); save(); status(`Added ${it.name} at ${fmt(at)}.`);
}
let libPreview = null;
function playUrl(url) { if (libPreview) libPreview.pause(); libPreview = new Audio(url); libPreview.play().catch(e => status('Could not play preview: ' + e.message)); }

/* ---------------- online library (Freesound.org) ---------------- */
const fsKey = () => localStorage.getItem('pcam.fsKey') || '';
let fsResults = [], fsQuery = '', fsCc0 = localStorage.getItem('pcam.fsCc0') !== '0';
async function fsSearch(q) {
  fsQuery = q; if (!fsKey()) return status('Paste your free Freesound API key first.');
  if (!navigator.onLine) return status('You are offline — use Built-in or My library.');
  status(`Searching Freesound for “${q}”…`);
  const u = new URL('https://freesound.org/apiv2/search/text/');
  u.search = new URLSearchParams({ query: q, token: fsKey(), page_size: '30', fields: 'id,name,duration,previews,license,username',
    filter: 'duration:[0 TO 30]' + (fsCc0 ? ' license:"Creative Commons 0"' : ''), sort: 'score' });
  try {
    const r = await fetch(u); if (r.status === 401) throw new Error('API key not accepted — check it on freesound.org/apiv2/apply');
    if (!r.ok) throw new Error('Freesound answered ' + r.status);
    const j = await r.json(); fsResults = j.results || [];
    status(`${j.count} sounds found for “${q}”${j.count > 30 ? ' (showing 30)' : ''}.`);
  } catch (e) { fsResults = []; status('Online search failed: ' + e.message); }
  renderInspector();
}
const shortLic = l => /Creative Commons 0|publicdomain\/zero/i.test(l) ? 'CC0 (free, no credit)' : /by-nc/i.test(l) ? 'CC BY-NC (credit, non-commercial)' : /by\//i.test(l) || /Attribution/i.test(l) ? 'CC BY (credit needed)' : l;
async function fsFetch(r) {
  status(`Downloading ${r.name}…`);
  const res = await fetch(r.previews['preview-hq-mp3']); if (!res.ok) throw new Error('download failed (' + res.status + ')');
  const item = { id: 'fs' + r.id, name: r.name.replace(/\.(wav|mp3|ogg|flac|aiff?)$/i, ''), ext: '.mp3', blob: await res.blob(), source: 'Freesound', author: r.username, license: shortLic(r.license), dur: r.duration, added: Date.now() };
  await libPut(item); return item;
}

/* ---------------- panel ---------------- */
let sfxTab = localStorage.getItem('pcam.sfxTab') || 'built';
let libCache = [];
function sfxPanel() {
  const tabs = [['built', 'Built-in'], ['lib', 'My library'], ['online', 'Online']].map(([k, l]) => `<span class="chip ${sfxTab === k ? 'on' : ''}" data-sfxtab="${k}">${l}</span>`).join('');
  let body = '';
  if (sfxTab === 'built') body = `<div class="sfxgrid">${SFX_KEYS.map(k => `<div class="sfx"><button class="small" data-sfxadd="${k}" title="Add at the playhead">${k}</button><button class="small pv" data-sfxpv="${k}" title="Preview">▶</button></div>`).join('')}</div>
    <div class="hint">Made on your device — work offline, free to use anywhere.</div>`;
  if (sfxTab === 'lib') body = `<div class="row"><button class="small" id="libImport">+ Add sound files</button><input type="file" id="libFile" accept="audio/*" multiple class="fileIn"><input type="text" id="libFind" placeholder="filter…" value=""></div>
    <div id="libList">${libCache.length ? libCache.map(it => `<div class="sfxrow" data-lib="${it.id}"><button class="small pv" data-libpv title="Preview">▶</button><div class="nm"><b></b><span class="hint"></span></div><button class="small" data-libadd>Add</button><button class="small pv" data-libdel title="Remove from library">✕</button></div>`).join('') : '<div class="hint">Empty. Save sounds here from Online, or add your own files. They stay on this device and work offline.</div>'}</div>`;
  if (sfxTab === 'online') body = fsKey() ? `<div class="row"><input type="text" id="fsQ" placeholder="search: whoosh, punch, crowd cheer…" value="${fsQuery.replace(/"/g, '&quot;')}"><button class="small acc" id="fsGo">Search</button></div>
    <div class="row"><label class="hint"><input type="checkbox" id="fsCc0" ${fsCc0 ? 'checked' : ''}> CC0 only (no credit needed)</label><span style="flex:1"></span><button class="small" id="fsKeyReset" title="Change API key">key</button></div>
    <div id="fsList">${fsResults.map((r, i) => `<div class="sfxrow" data-fs="${i}"><button class="small pv" data-fspv title="Preview">▶</button><div class="nm"><b></b><span class="hint"></span></div><button class="small" data-fsadd title="Add at playhead + save to My library">Add</button><button class="small pv" data-fssave title="Save to My library">↓</button></div>`).join('')}</div>
    <div class="hint">From freesound.org. Anything you add is saved to My library, so it works offline afterwards.</div>`
    : `<div class="hint" style="margin-bottom:6px">Search 600,000+ free sounds on Freesound.org. It needs a free API key (one-time):<br>1. Make a free account at freesound.org<br>2. Open freesound.org/apiv2/apply and create a key<br>3. Paste the key below. It is stored only on this device.</div>
    <div class="row"><input type="text" id="fsKeyIn" placeholder="Freesound API key"><button class="small acc" id="fsKeySave">Save</button></div>`;
  return `<h3 id="sfxHead">Sound effects</h3><div class="chips">${tabs}</div>${body}
    <div class="hint" style="margin:6px 0 4px">Auto-place a built-in sound:</div>
    <div class="row" style="flex-wrap:wrap"><select id="sfxAutoName" style="width:auto">${SFX_KEYS.map(k => `<option ${k === 'Whoosh' ? 'selected' : ''}>${k}</option>`).join('')}</select>
      <button class="small" id="sfxCuts">every cut</button><button class="small" id="sfxTexts">every text</button><button class="small" id="sfxCaps">every caption</button></div>
    <div class="row"><button class="small" id="sfxClear">Remove all built-in SFX</button></div>`;
}
function wireSfxPanel(el) {
  el.querySelectorAll('[data-sfxtab]').forEach(c => c.onclick = async () => { sfxTab = c.dataset.sfxtab; localStorage.setItem('pcam.sfxTab', sfxTab); if (sfxTab === 'lib') libCache = await libAll(); renderInspector(); $('#sfxHead')?.scrollIntoView({ block: 'start' }); });
  el.querySelectorAll('[data-sfxadd]').forEach(b => b.onclick = () => addSfxNow(b.dataset.sfxadd));
  el.querySelectorAll('[data-sfxpv]').forEach(b => b.onclick = () => previewSfx(b.dataset.sfxpv));
  const nm = () => $('#sfxAutoName').value;
  $('#sfxCuts').onclick = async () => status(await autoSfx('cuts', nm()));
  $('#sfxTexts').onclick = async () => status(await autoSfx('texts', nm()));
  $('#sfxCaps').onclick = async () => status(await autoSfx('captions', nm()));
  $('#sfxClear').onclick = () => { snap(true); status(removeSfx()); };
  // my library
  el.querySelectorAll('[data-lib]').forEach(row => {
    const it = libCache.find(x => x.id === row.dataset.lib);
    row.querySelector('b').textContent = it.name; row.querySelector('.hint').textContent = [it.dur && it.dur.toFixed(1) + 's', it.source, it.license].filter(Boolean).join(' · ');
    row.querySelector('[data-libpv]').onclick = () => playUrl(URL.createObjectURL(it.blob));
    row.querySelector('[data-libadd]').onclick = () => addLibSound(it);
    row.querySelector('[data-libdel]').onclick = async () => { await libDel(it.id); libCache = await libAll(); renderInspector(); };
  });
  const lf = $('#libFind'); if (lf) lf.oninput = () => el.querySelectorAll('[data-lib]').forEach(r => r.style.display = r.querySelector('b').textContent.toLowerCase().includes(lf.value.toLowerCase()) ? '' : 'none');
  if ($('#libImport')) {
    $('#libImport').onclick = () => $('#libFile').click();
    $('#libFile').onchange = async e => {
      for (const f of e.target.files) {
        const dur = await new Promise(r => { const a = new Audio(URL.createObjectURL(f)); a.onloadedmetadata = () => r(isFinite(a.duration) ? a.duration : 0); a.onerror = () => r(0); });
        await libPut({ id: 'my' + uid(), name: f.name.replace(/\.[^.]+$/, ''), ext: (f.name.match(/\.[^.]+$/) || ['.mp3'])[0], blob: f, source: 'Your file', dur, added: Date.now() });
      }
      libCache = await libAll(); renderInspector(); status('Saved to My library — available offline.');
    };
  }
  // online
  if ($('#fsKeySave')) $('#fsKeySave').onclick = () => { const k = $('#fsKeyIn').value.trim(); if (!k) return; localStorage.setItem('pcam.fsKey', k); renderInspector(); status('Freesound key saved on this device.'); };
  if ($('#fsKeyReset')) $('#fsKeyReset').onclick = () => { if (confirm('Remove the saved Freesound API key?')) { localStorage.removeItem('pcam.fsKey'); renderInspector(); } };
  if ($('#fsGo')) {
    const go = () => { const q = $('#fsQ').value.trim(); if (q) fsSearch(q); };
    $('#fsGo').onclick = go; $('#fsQ').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') go(); };
    $('#fsCc0').onchange = e => { fsCc0 = e.target.checked; localStorage.setItem('pcam.fsCc0', fsCc0 ? '1' : '0'); if (fsQuery) fsSearch(fsQuery); };
  }
  el.querySelectorAll('[data-fs]').forEach(row => {
    const r = fsResults[+row.dataset.fs];
    row.querySelector('b').textContent = r.name; row.querySelector('.hint').textContent = `${(+r.duration).toFixed(1)}s · ${r.username} · ${shortLic(r.license)}`;
    row.querySelector('[data-fspv]').onclick = () => playUrl(r.previews['preview-hq-mp3']);
    const at = () => T;
    row.querySelector('[data-fsadd]').onclick = async () => { const t = at(); try { await addLibSound(await fsFetch(r), t); } catch (e) { status('Could not add: ' + e.message); } };
    row.querySelector('[data-fssave]').onclick = async () => { try { await fsFetch(r); status(`Saved “${r.name}” to My library.`); } catch (e) { status('Could not save: ' + e.message); } };
  });
}
const _renderInspector = renderInspector;
renderInspector = function () {
  _renderInspector();
  if (findSel()) return;
  const el = $('#inspector'), anchor = [...el.querySelectorAll('h3')].find(h => h.textContent.startsWith('Add text'));
  if (!anchor) return;
  anchor.insertAdjacentHTML('beforebegin', sfxPanel());
  wireSfxPanel(el);
};
$('#bSfx').onclick = () => {
  stop(); sel = null; renderAll();
  if (typeof setTab === 'function' && matchMedia('(max-width:820px)').matches) setTab('inspector');
  const h = $('#sfxHead'); if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
};
if (sfxTab === 'lib') libAll().then(l => { libCache = l; renderInspector(); });

/* ---------------- commands ---------------- */
const sfxRe = SFX_KEYS.map(k => k.toLowerCase()).sort((a, b) => b.length - a.length).join('|');
const findSfx = s => SFX_KEYS.find(k => k.toLowerCase() === s);
CMDS.unshift(
  [new RegExp(`^(?:add |put |play )?(?:a |an |the )?(${sfxRe})s?(?: sound| sfx| effect)?\\s+(?:on|at|to) (?:every |each |all )?(cuts?|transitions?|clips?|texts?|titles?|captions?)$`), m => {
    const kind = /cut|transition|clip/.test(m[2]) ? 'cuts' : /caption/.test(m[2]) ? 'captions' : 'texts';
    autoSfx(kind, findSfx(m[1])).then(r => { status(r); cmdLog.unshift({ q: '', a: r, ok: true }); renderCmdLog(); }); return 'Adding sound effects…';
  }],
  [new RegExp(`^(?:add |put |play |insert )(?:a |an |the )?(${sfxRe})(?: sound| sfx| effect)?(?:\\s+(?:at|here)\\s*${NUM}?)?$`), m => {
    const name = findSfx(m[1]), at = m[2] ? parseTime(m[2]) : T;
    addSfx(name, at).then(() => { renderAll(); save(); }); return `Added ${name} at ${fmt(at)}.`;
  }],
  [/^(remove|delete|clear) (all )?(the )?(sound effects|sfx)$/, () => removeSfx()],
  [/^(?:search|find) (?:online |freesound )?(?:for )?(?:sounds?|sfx|sound effects?)?\s*(?:for |of |like )?(.+)$/, m => { sfxTab = 'online'; localStorage.setItem('pcam.sfxTab', 'online'); $('#bSfx').click(); fsSearch(m[1]); return fsKey() ? `Searching Freesound for “${m[1]}”…` : 'Add your free Freesound API key in the Sound effects → Online tab first.'; }],
  [/^(sound effects|sfx|list sound effects)$/, () => { $('#bSfx').click(); return 'Sound effects: ' + SFX_KEYS.join(', ') + '.'; }],
);

/* ---------------- after a reload: rebuild SFX files (they are generated, so nothing to re-import) ---------------- */
setTimeout(async () => {
  try { const items = await libAll(); for (const a of Object.values(assets).filter(a => a.missing)) { const it = items.find(i => libFileName(i) === a.name); if (it) addFiles([new File([it.blob], a.name, { type: it.blob.type || 'audio/mpeg' })], { asAudio: true }); } } catch (e) { }
  const miss = Object.values(assets).filter(a => a.missing && /^SFX .+\.wav$/.test(a.name) && SFX[a.name.slice(4, -4)]);
  for (const a of miss) addFiles([wavFile(await renderSfx(a.name.slice(4, -4)), a.name.slice(4, -4))], { asAudio: true });
}, 800);
