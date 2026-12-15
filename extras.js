/* PCAM — audio effects (EQ, noise reduction, voice enhance, voice changer), beat sync,
   AI voiceover (text to speech), translated captions, more text animations + fonts,
   templates and auto-reframe. */
'use strict';

/* ================= audio effects chain (per clip / audio item) ================= */
const VOICE_FX = { none: 'None', robot: 'Robot', phone: 'Phone call', radio: 'Old radio', megaphone: 'Megaphone', echo: 'Echo', hall: 'Big hall', underwater: 'Underwater', deep: 'Deep voice (darker)', chipmunk: 'Thin voice (brighter)' };
const AFX_KEYS = ['eqLow', 'eqMid', 'eqHigh', 'denoise', 'enhance', 'voiceFx', 'normGain', 'limit'];
let hallIR = null;
function makeIR(ctx, secs = 2.2, decay = 3) {
  const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
  return b;
}
function distCurve(k) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return c; }
HOOKS.audioChain = () => {
  const ctx = audioCtx;
  const input = ctx.createGain(), output = ctx.createGain(), post = ctx.createGain(), lim = ctx.createDynamicsCompressor();
  post.connect(lim); lim.connect(output);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 20;
  const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 200;
  const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 1500; mid.Q.value = .8;
  const high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 5000;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000;
  const presence = ctx.createBiquadFilter(); presence.type = 'peaking'; presence.frequency.value = 3200; presence.Q.value = 1; presence.gain.value = 0;
  const comp = ctx.createDynamicsCompressor(), makeup = ctx.createGain();
  input.connect(hp); hp.connect(low); low.connect(mid); mid.connect(high); high.connect(lp); lp.connect(presence); presence.connect(comp); comp.connect(makeup);
  let fxNodes = [], cur = '';
  const setFx = kind => {
    if (kind === cur) return; cur = kind;
    try { makeup.disconnect(); } catch (e) { }
    fxNodes.forEach(n => { try { n.stop && n.stop(); } catch (e) { } try { n.disconnect(); } catch (e) { } }); fxNodes = [];
    const N = (n) => (fxNodes.push(n), n);
    const bp = (f, q) => { const b = N(ctx.createBiquadFilter()); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; return b; };
    const shaper = k => { const s = N(ctx.createWaveShaper()); s.curve = distCurve(k); s.oversample = '2x'; return s; };
    if (kind === 'robot') {
      const ring = N(ctx.createGain()); ring.gain.value = 0; const osc = N(ctx.createOscillator()); osc.frequency.value = 55; osc.type = 'square';
      const depth = N(ctx.createGain()); depth.gain.value = 1; osc.connect(depth); depth.connect(ring.gain); osc.start();
      const dl = N(ctx.createDelay(.05)); dl.delayTime.value = .012; const fb = N(ctx.createGain()); fb.gain.value = .45;
      makeup.connect(ring); ring.connect(dl); dl.connect(fb); fb.connect(dl); ring.connect(post); dl.connect(post);
    } else if (kind === 'phone') { const b = bp(1700, 1.1), s = shaper(8), g = N(ctx.createGain()); g.gain.value = .6; makeup.connect(b); b.connect(s); s.connect(g); g.connect(post); }
    else if (kind === 'radio') { const b = bp(1400, .7), s = shaper(20), g = N(ctx.createGain()); g.gain.value = .45; makeup.connect(b); b.connect(s); s.connect(g); g.connect(post); }
    else if (kind === 'megaphone') { const b = bp(1800, 2), s = shaper(60), g = N(ctx.createGain()); g.gain.value = .35; makeup.connect(b); b.connect(s); s.connect(g); g.connect(post); }
    else if (kind === 'underwater') { const l = N(ctx.createBiquadFilter()); l.type = 'lowpass'; l.frequency.value = 450; l.Q.value = 6; makeup.connect(l); l.connect(post); }
    else if (kind === 'deep') { const l = N(ctx.createBiquadFilter()); l.type = 'lowshelf'; l.frequency.value = 250; l.gain.value = 9; const h = N(ctx.createBiquadFilter()); h.type = 'lowpass'; h.frequency.value = 3500; makeup.connect(l); l.connect(h); h.connect(post); }
    else if (kind === 'chipmunk') { const l = N(ctx.createBiquadFilter()); l.type = 'highpass'; l.frequency.value = 600; const h = N(ctx.createBiquadFilter()); h.type = 'highshelf'; h.frequency.value = 3000; h.gain.value = 8; makeup.connect(l); l.connect(h); h.connect(post); }
    else if (kind === 'echo' || kind === 'hall') {
      makeup.connect(post); const wet = N(ctx.createGain());
      if (kind === 'echo') { const d = N(ctx.createDelay(1)); d.delayTime.value = .32; const fb = N(ctx.createGain()); fb.gain.value = .42; makeup.connect(d); d.connect(fb); fb.connect(d); d.connect(wet); wet.gain.value = .55; }
      else { const cv = N(ctx.createConvolver()); cv.buffer = hallIR || (hallIR = makeIR(ctx)); makeup.connect(cv); cv.connect(wet); wet.gain.value = .5; }
      wet.connect(post);
    } else makeup.connect(post);
  };
  setFx('none');
  let lastKey = '';
  return {
    input, output,
    set(item) {
      const key = AFX_KEYS.map(k => item[k] ?? '').join('|'); if (key === lastKey) return; lastKey = key;
      low.gain.value = item.eqLow || 0; mid.gain.value = item.eqMid || 0; high.gain.value = item.eqHigh || 0;
      const dn = item.denoise || 0;   // rumble + hiss filters (simple, not a spectral denoiser)
      hp.frequency.value = 20 + dn * 130; lp.frequency.value = dn ? 16000 - dn * 9000 : 20000;
      const en = !!item.enhance;
      presence.gain.value = en ? 4 : 0;
      comp.threshold.value = en ? -26 : 0; comp.ratio.value = en ? 4 : 1; comp.knee.value = en ? 8 : 0; comp.attack.value = .004; comp.release.value = .18;
      makeup.gain.value = en ? 1.6 : 1;
      if (en && !dn) hp.frequency.value = 80;
      setFx(item.voiceFx || 'none');
      post.gain.value = Math.pow(10, (item.normGain || 0) / 20);
      const L = !!item.limit; lim.threshold.value = L ? -1.5 : 0; lim.knee.value = 0; lim.ratio.value = L ? 20 : 1; lim.attack.value = .002; lim.release.value = .12;
    }
  };
};
ATTR_KEYS.push(...AFX_KEYS.filter(k => k !== 'normGain' && k !== 'limit'));
const db = v => `<input type="range" min="-15" max="15" step="1" data-k="${v[0]}" value="${v[1] || 0}"><span class="v" data-v="${v[0]}">${(+(v[1] || 0)).toFixed(0)}</span>`;
function audioFxPanel(o) {
  return `<h3 id="afxHead">Audio effects</h3>
    ${field('Bass (dB)', db(['eqLow', o.eqLow]))}
    ${field('Mids (dB)', db(['eqMid', o.eqMid]))}
    ${field('Treble (dB)', db(['eqHigh', o.eqHigh]))}
    ${field('Noise reduce', `<input type="range" min="0" max="1" step=".05" data-k="denoise" value="${o.denoise || 0}"><span class="v" data-v="denoise">${(+(o.denoise || 0)).toFixed(2)}</span>`)}
    ${field('Voice enhance', `<input type="checkbox" data-k="enhance" ${o.enhance ? 'checked' : ''}> <span class="hint">clearer, louder, even</span>`)}
    ${field('Voice effect', `<select data-k="voiceFx">${Object.entries(VOICE_FX).map(([k, v]) => `<option value="${k}" ${(o.voiceFx || 'none') === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}`;
}

/* ================= beat detection + beat sync ================= */
async function detectBeats(x) {
  const a = assets[x.asset]; if (!a || !a.url) throw new Error('audio file missing');
  ensureAudio();
  const buf = await audioCtx.decodeAudioData(await (await fetch(a.url)).arrayBuffer());
  const sr = 11025, off = new OfflineAudioContext(1, Math.ceil(buf.duration * sr), sr);
  const src = off.createBufferSource(); src.buffer = buf;
  const lpf = off.createBiquadFilter(); lpf.type = 'lowpass'; lpf.frequency.value = 180;
  const g = off.createGain(); g.gain.value = .5;
  src.connect(lpf); lpf.connect(off.destination); src.connect(g); g.connect(off.destination); src.start();
  const d = (await off.startRendering()).getChannelData(0);
  const hop = 256, fps = sr / hop, n = Math.floor(d.length / hop), env = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { let e = 0; for (let j = 0; j < hop; j++) { const v = d[i * hop + j]; e += v * v; } e = Math.log(1e-6 + e); env[i] = Math.max(0, e - prev); prev = e; }
  // remove the local average so only real hits stand out
  const on = new Float32Array(n), w = Math.round(fps * .5);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - w); j < Math.min(n, i + w); j++) { s += env[j]; c++; } on[i] = Math.max(0, env[i] - s / c); }
  // tempo by autocorrelation (70–180 BPM, gently preferring ~120)
  let best = 0, bestLag = Math.round(fps * .5);
  for (let lag = Math.round(fps * 60 / 180); lag <= Math.round(fps * 60 / 70); lag++) {
    let s = 0; for (let i = lag; i < n; i++) s += on[i] * on[i - lag];
    const bpm = 60 * fps / lag; s *= Math.exp(-Math.pow(Math.log2(bpm / 120), 2) * .5);
    if (s > best) { best = s; bestLag = lag; }
  }
  let bestOff = 0, bo = -1;
  for (let o = 0; o < bestLag; o++) { let s = 0; for (let i = o; i < n; i += bestLag) s += on[i]; if (s > bo) { bo = s; bestOff = o; } }
  const beats = [];
  for (let i = bestOff; i < n; i += bestLag) { let k = i; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) if (on[j] > on[k]) k = j; beats.push(+(k / fps).toFixed(3)); }
  x.beats = beats; x.bpm = Math.round(60 * fps / bestLag);
  return x;
}
function beatPoints() {
  const out = [];
  for (const x of S.audio) if (x.beats) for (const b of x.beats) { if (b < x.in || b > x.out) continue; out.push(x.start + (b - x.in)); }
  return out.sort((a, b) => a - b);
}
function musicItem() { const o = findSel(); if (o && sel.kind === 'aud') return o; return S.audio.filter(x => assets[x.asset]).sort((a, b) => audLen(b) - audLen(a))[0]; }
async function runBeats() {
  const x = musicItem(); if (!x) return 'Add music first (♪ Music button).';
  busy('Finding the beat…');
  try { await detectBeats(x); busy(false); renderTimeline(); save(); return `Found ${x.beats.length} beats (${x.bpm} BPM). They show on the ruler, and cuts now snap to them.`; }
  catch (e) { busy(false); return 'Beat detection failed: ' + e.message; }
}
// make every cut land on a beat (trims the end of each clip to the nearest beat)
function cutToBeat(every = 1) {
  const bp = beatPoints(); if (!bp.length) return 'Detect beats first (“detect beats”).';
  snap(true); layout();
  let t0 = 0, changed = 0;
  for (const c of S.clips) {
    const len = clipLen(c), want = t0 + len;
    const cand = bp.filter((b, i) => i % every === 0 && b > t0 + .35);
    if (!cand.length) break;
    const b = cand.reduce((p, q) => Math.abs(q - want) < Math.abs(p - want) ? q : p);
    const newLen = b - t0;
    if (c.freeze) { c.hold = newLen; changed++; }
    else if (!c.ramp || c.ramp === 'none') {
      const sp = c.speed || 1, maxLen = (c.reverse ? c.out - 0 : assets[c.asset] && assets[c.asset].duration - c.in) / sp;
      const L = Math.min(newLen, maxLen || newLen);
      if (c.reverse) c.in = Math.max(0, c.out - L * sp); else c.out = c.in + L * sp; changed++;
    }
    layout(); t0 = c._e;
  }
  if (S.texts.some(x => x.auto)) rebuildCaptions();
  renderAll(); save(); return `${changed} cuts moved onto the beat.`;
}
function pulseAt(t) {
  const amt = S.fx.beatPulse || 0; if (!amt) return 1;
  const bp = beatPoints(); let last = -1e9; for (const b of bp) { if (b > t) break; last = b; }
  const dt = t - last; return dt >= 0 && dt < .4 ? 1 + amt * .07 * Math.exp(-dt * 9) : 1;
}
const _drawFrameX = drawFrame;
drawFrame = function (t) { frameZoomMul = pulseAt(t); const r = _drawFrameX(t); frameZoomMul = 1; return r; };
HOOKS.afterFx.push(ctx => {
  const amt = S.fx.beatFlash || 0; if (!amt) return; const bp = beatPoints(); let last = -1e9; for (const b of bp) { if (b > T) break; last = b; }
  const dt = T - last; if (dt >= 0 && dt < .15) { ctx.fillStyle = `rgba(255,255,255,${amt * .35 * (1 - dt / .15)})`; ctx.fillRect(0, 0, W, H); }
});
HOOKS.timeline.push(() => {
  const r = $('#ruler'); if (!r) return;
  for (const b of beatPoints()) { const d = document.createElement('div'); d.className = 'beat'; d.style.left = b * pps + 'px'; r.appendChild(d); }
});

/* ================= AI voiceover (Kokoro text-to-speech, runs in the browser) ================= */
const TTS_VOICES = { af_heart: 'Heart (US, female)', af_bella: 'Bella (US, female)', af_nicole: 'Nicole (US, whisper)', am_michael: 'Michael (US, male)', am_fenrir: 'Fenrir (US, male)', am_puck: 'Puck (US, male)', bf_emma: 'Emma (UK, female)', bm_george: 'George (UK, male)', bm_fable: 'Fable (UK, male)' };
let tts = null;
async function loadTts() {
  if (tts) return tts;
  busy('Downloading AI voice (first time only, ~90 MB)…');
  const { KokoroTTS } = await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm');
  let dev = 'wasm';
  tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: dev,
    progress_callback: p => { if (p.status === 'progress' && p.total) busy(`Downloading AI voice… ${(p.loaded / 1e6).toFixed(0)} / ${(p.total / 1e6).toFixed(0)} MB`); } });
  return tts;
}
async function speak(text, voice, at = T) {
  text = (text || '').trim(); if (!text) return 'Nothing to say — type the words first.';
  voice = TTS_VOICES[voice] ? voice : (localStorage.getItem('pcam.voice') || 'af_heart');
  try {
    await loadTts(); busy('Speaking…');
    const audio = await tts.generate(text, { voice });
    const blob = audio.toBlob ? audio.toBlob() : new Blob([audio.toWav()], { type: 'audio/wav' });
    const name = 'Voice ' + text.slice(0, 28).replace(/[\\/:*?"<>|\n]/g, ' ').trim();
    const it = { id: uid(), name, blob, ext: '.wav', added: Date.now(), author: 'AI voice', license: 'CC0', dur: 0 };
    await libPut(it); await addLibSound(it, at); busy(false);
    return `AI voiceover added at ${fmt(at)} (also saved in My library).`;
  } catch (e) { busy(false); console.error(e); return 'AI voice failed (needs internet the first time): ' + e.message; }
}
async function speakScript() {
  const lines = ($('#scriptIn').value || '').split('\n').map(s => s.trim()).filter(Boolean);
  if (!lines.length) return status('Type your script first.');
  let at = T; const voice = localStorage.getItem('pcam.voice') || 'af_heart';
  try { await loadTts(); } catch (e) { busy(false); return status('AI voice failed: ' + e.message); }
  for (let i = 0; i < lines.length; i++) {
    busy(`Speaking line ${i + 1} / ${lines.length}…`);
    try {
      const audio = await tts.generate(lines[i], { voice }), blob = audio.toBlob ? audio.toBlob() : new Blob([audio.toWav()], { type: 'audio/wav' });
      const it = { id: uid(), name: `Voice ${i + 1} ${lines[i].slice(0, 22).replace(/[\\/:*?"<>|]/g, ' ')}`.trim(), blob, ext: '.wav', added: Date.now(), author: 'AI voice', license: 'CC0' };
      await libPut(it); await addLibSound(it, at);
      at += (audio.audio ? audio.audio.length / audio.sampling_rate : lines[i].split(/\s+/).length / 2.6) + .25;
    } catch (e) { console.error(e); }
  }
  busy(false); status(`Voiceover for ${lines.length} lines added from ${fmt(T)}.`);
}
$('#bScriptText').insertAdjacentHTML('afterend', '<button class="small" id="bSpeak" title="Read your script with an AI voice and put it on the audio track">🔊 AI voice</button>');
$('#bScriptText').parentNode.insertAdjacentHTML('afterend', `<div class="row" style="margin-top:4px"><label style="min-width:auto">Voice</label><select id="ttsVoice">${Object.entries(TTS_VOICES).map(([k, v]) => `<option value="${k}" ${(localStorage.getItem('pcam.voice') || 'af_heart') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`);
$('#ttsVoice').onchange = e => localStorage.setItem('pcam.voice', e.target.value);
$('#bSpeak').onclick = speakScript;

/* ================= translated captions ================= */
const NLLB = { en: 'eng_Latn', pl: 'pol_Latn', es: 'spa_Latn', fr: 'fra_Latn', de: 'deu_Latn', pt: 'por_Latn', it: 'ita_Latn', nl: 'nld_Latn', uk: 'ukr_Cyrl', ru: 'rus_Cyrl', sv: 'swe_Latn', no: 'nob_Latn', da: 'dan_Latn', tr: 'tur_Latn', ar: 'arb_Arab', hi: 'hin_Deva', ja: 'jpn_Jpan', ko: 'kor_Hang', zh: 'zho_Hans', ro: 'ron_Latn', cs: 'ces_Latn' };
const LANG_NAMES = { english: 'en', polish: 'pl', spanish: 'es', french: 'fr', german: 'de', portuguese: 'pt', italian: 'it', dutch: 'nl', ukrainian: 'uk', russian: 'ru', swedish: 'sv', norwegian: 'no', danish: 'da', turkish: 'tr', arabic: 'ar', hindi: 'hi', japanese: 'ja', korean: 'ko', chinese: 'zh', romanian: 'ro', czech: 'cs' };
let mt = null;
async function translateCaptions(to) {
  const caps = S.texts.filter(x => x.auto); if (!caps.length) return 'Make auto-captions first.';
  if (!NLLB[to]) return 'Languages: ' + Object.keys(LANG_NAMES).join(', ') + '.';
  const from = (S.cap && S.cap.lang && S.cap.lang !== 'auto') ? S.cap.lang : 'en';
  if (from === to) return 'Captions are already in that language.';
  try {
    if (!mt) {
      busy('Downloading translation AI (first time only, ~600 MB)…');
      const tf = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3');
      mt = await tf.pipeline('translation', 'Xenova/nllb-200-distilled-600M', { dtype: 'q8', progress_callback: p => { if (p.status === 'progress' && p.total) busy(`Downloading translation AI… ${(p.loaded / 1e6).toFixed(0)} / ${(p.total / 1e6).toFixed(0)} MB`); } });
    }
    snap(true);
    // translate whole sentences (better than word groups), then spread them back over the caption groups
    const sentences = []; let curS = [];
    caps.sort((a, b) => a.start - b.start).forEach((L, i) => { curS.push(L); if (/[.?!]$/.test(L.raw || L.text) || i === caps.length - 1 || caps[i + 1].start - L.end > .8) { sentences.push(curS); curS = []; } });
    let done = 0;
    for (const grp of sentences) {
      const src = grp.map(L => L.raw || L.text).join(' ');
      const out = await mt(src, { src_lang: NLLB[from], tgt_lang: NLLB[to] }), txt = (out[0] && out[0].translation_text) || src;
      const words = txt.split(/\s+/), per = Math.max(1, Math.ceil(words.length / grp.length));
      grp.forEach((L, i) => { L.text = words.slice(i * per, (i + 1) * per).join(' ') || '…'; if (S.cap && S.cap.upper) L.text = L.text.toUpperCase(); delete L.words; });
      done += grp.length; busy(`Translating… ${done} / ${caps.length}`);
    }
    busy(false); renderAll(); save(); return `Captions translated to ${to.toUpperCase()}. (Making captions again resets them to the original language.)`;
  } catch (e) { busy(false); console.error(e); return 'Translation failed (needs internet the first time): ' + e.message; }
}
// Whisper can translate any speech straight to English captions
const _transcribeAsset = transcribeAsset;
transcribeAsset = async function (a, cs) {
  if (!cs.toEnglish) return _transcribeAsset(a, cs);
  const audio = await pcm16k(a), opts = { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5, task: 'translate' };
  if (cs.lang !== 'auto') opts.language = cs.lang;
  const model = cs.model.replace('.en', '');
  await loadAsr(model, 'wasm'); busy(`Listening to ${a.name} and translating to English…`);
  const out = await asr(audio, opts);
  return (out.chunks || []).map(c => ({ w: c.text.trim(), s: c.timestamp[0], e: c.timestamp[1] ?? c.timestamp[0] + .3 })).filter(x => x.w);
};

/* ================= more text animations + fonts ================= */
Object.assign(ANIMS, { bounce: 'Bounce', drop: 'Drop in', zoomin: 'Zoom in', blurin: 'Blur in', slideleft: 'Slide from side', glitch: 'Glitch', flicker: 'Flicker', sway: 'Sway', shake: 'Shake', heartbeat: 'Heartbeat' });
const ANIMS_OUT = { none: 'None', fade: 'Fade out', slidedown: 'Slide down', pop: 'Pop out', blur: 'Blur out', zoom: 'Zoom away' };
['Montserrat', 'Oswald', 'Poppins', 'Bangers', 'Permanent Marker', 'Pacifico', 'Lobster', 'Archivo Black', 'Caveat', 'Space Grotesk'].forEach(f => FONTS.includes(f) || FONTS.push(f));
HOOKS.text.push(L => {
  if (!(playing || exporting)) return L;
  const r = T - L.start, dur = L.end - L.start, o = { ...L }, out = dur - r;
  const eo = p => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
  switch (L.anim) {
    case 'bounce': { const p = clamp(r / .5, 0, 1); o.y = L.y - (1 - p) * Math.abs(Math.cos(p * Math.PI * 2.5)) * .08 * (1 - p); o.opacity = (L.opacity ?? 1) * Math.min(1, r / .1); break; }
    case 'drop': o.y = L.y - (1 - eo(r / .35)) * .25; o.opacity = (L.opacity ?? 1) * clamp(r / .2, 0, 1); break;
    case 'zoomin': o.size = L.size * (.3 + .7 * eo(r / .3)); o.opacity = (L.opacity ?? 1) * clamp(r / .2, 0, 1); break;
    case 'blurin': o.blur = (L.blur || 0) + (1 - eo(r / .4)) * 18; o.opacity = (L.opacity ?? 1) * clamp(r / .3, 0, 1); break;
    case 'slideleft': o.x = L.x - (1 - eo(r / .35)) * .6; break;
    case 'glitch': if (r < .4 || Math.random() < .04) { o.x = L.x + (Math.random() - .5) * .03; o.y = L.y + (Math.random() - .5) * .01; o.color = Math.random() < .5 ? '#ff2bd6' : '#2bf6ff'; } break;
    case 'flicker': if (r < .5) o.opacity = (L.opacity ?? 1) * (Math.random() < .5 ? .15 : 1); break;
    case 'sway': o.rot = (L.rot || 0) + Math.sin(r * 3) * 4; break;
    case 'shake': o.x = L.x + Math.sin(r * 47) * .006; o.y = L.y + Math.cos(r * 59) * .004; break;
    case 'heartbeat': { const ph = (r % .8) / .8; o.size = L.size * (1 + .08 * Math.max(0, Math.sin(ph * Math.PI * 2)) ** 3); break; }
  }
  if (L.animOut && L.animOut !== 'none' && out < .35) {
    const p = 1 - clamp(out / .35, 0, 1);
    if (L.animOut === 'fade') o.opacity = (o.opacity ?? 1) * (1 - p);
    if (L.animOut === 'slidedown') { o.y += p * p * .2; o.opacity = (o.opacity ?? 1) * (1 - p); }
    if (L.animOut === 'pop') { o.size *= 1 - p * .7; o.opacity = (o.opacity ?? 1) * (1 - p * p); }
    if (L.animOut === 'blur') { o.blur = (o.blur || 0) + p * 20; o.opacity = (o.opacity ?? 1) * (1 - p); }
    if (L.animOut === 'zoom') { o.size *= 1 + p * 1.5; o.opacity = (o.opacity ?? 1) * (1 - p); }
  }
  return o;
});

/* ================= templates (save a style, apply it anywhere) ================= */
const TEXT_STYLE_KEYS = ['size', 'font', 'weight', 'color', 'italic', 'align', 'bg', 'boxColor', 'stroke', 'strokeColor', 'shadow', 'glow', 'hl', 'anim', 'animOut', 'spacing', 'opacity', 'wrap', 'x', 'y'];
const BUILTIN_TEMPLATES = {
  'Podcast clip': { aspect: '9:16', cap: 'Word pop', fx: { vignette: .25, progress: true }, clips: { enhance: true, denoise: .3 }, punch: true },
  'Vlog': { fx: { grain: .15 }, clips: { look: 'warm', transition: 'whip' } },
  'Cinematic': { aspect: '16:9', fx: { letterbox: 1, grain: .3, vignette: .35 }, clips: { lut: 'Teal & orange', lutMix: .8, transition: 'dissolve' } },
  'Tutorial': { clips: { enhance: true, transition: 'zoom' }, fx: { progress: true } },
  'Hype / TikTok': { aspect: '9:16', fx: { beatPulse: 1 }, clips: { transition: 'glitch', rgb: .2 }, cap: 'Word pop' },
  'Noir': { clips: { lut: 'Noir', lutMix: 1, transition: 'dissolve' }, fx: { grain: .45, vignette: .5 } },
};
const userTemplates = () => { try { return JSON.parse(localStorage.getItem('pcam.templates') || '{}'); } catch (e) { return {}; } };
function applyTemplate(name) {
  const u = userTemplates()[name];
  snap(true);
  if (u) {
    if (u.kind === 'text') { const t = targetTexts('all'); if (!t.length) return 'No text to apply it to.'; t.forEach(L => TEXT_STYLE_KEYS.forEach(k => { if (u.attrs[k] !== undefined && k !== 'x' && k !== 'y') L[k] = u.attrs[k]; })); }
    else S.clips.forEach(c => Object.assign(c, JSON.parse(JSON.stringify(u.attrs))));
    renderAll(); save(); return `Template “${name}” applied.`;
  }
  const t = BUILTIN_TEMPLATES[name]; if (!t) return 'No template called ' + name;
  if (t.aspect) { S.aspect = t.aspect; $('#aspect').value = t.aspect; }
  Object.assign(S.fx, t.fx || {});
  S.clips.forEach((c, i) => { Object.assign(c, t.clips || {}); if (i === 0 && c.transition !== 'cut') c.transition = 'cut'; if (t.punch) c.zoom = i % 2 ? 1.18 : 1; });
  if (t.cap && S.texts.some(x => x.auto)) restyleCaptions({ preset: t.cap, ...TEXT_PRESETS[t.cap] });
  if (typeof resize === 'function') resize();
  renderAll(); save(); return `Template “${name}” applied.`;
}
function saveTemplate(name) {
  const o = findSel(); if (!o || !sel || !['clip', 'text'].includes(sel.kind)) return 'Select a clip or text first, then save its style.';
  name = (name || '').trim() || prompt('Template name:', sel.kind === 'text' ? 'My text style' : 'My clip style'); if (!name) return 'Cancelled.';
  const attrs = {};
  if (sel.kind === 'text') TEXT_STYLE_KEYS.forEach(k => { if (o[k] !== undefined) attrs[k] = o[k]; });
  else ATTR_KEYS.forEach(k => { if (o[k] !== undefined && k !== 'kf') attrs[k] = JSON.parse(JSON.stringify(o[k])); });
  const all = userTemplates(); all[name] = { kind: sel.kind, attrs }; localStorage.setItem('pcam.templates', JSON.stringify(all));
  renderInspector(); return `Saved template “${name}”.`;
}
function templatesPanel() {
  const u = userTemplates();
  return `<h3 id="tplHead">Templates</h3>
    <div class="chips">${Object.keys(BUILTIN_TEMPLATES).map(n => `<span class="chip" data-tpl="${n}">${n}</span>`).join('')}</div>
    ${Object.keys(u).length ? `<div class="hint" style="margin:6px 0 2px">Yours:</div><div class="chips">${Object.entries(u).map(([n, t]) => `<span class="chip" data-tpl="${n.replace(/"/g, '&quot;')}">${t.kind === 'text' ? 'T ' : '▭ '}${n.replace(/</g, '&lt;')}<b data-tpldel title="Delete" style="margin-left:6px;opacity:.6">✕</b></span>`).join('')}</div>` : ''}
    <div class="hint" style="margin:4px 0 10px">Built-in templates restyle the whole video. Save your own: select a clip or text → “★ Save as template”.</div>
    <h3>Beat sync</h3>
    <div class="row"><button class="small" id="bBeats">Detect beats</button><button class="small" id="bCutBeat">Cuts → beat</button></div>
    ${field('Beat zoom pulse', `<input type="range" min="0" max="1" step=".05" data-fx="beatPulse" value="${S.fx.beatPulse || 0}">`)}
    ${field('Beat flash', `<input type="range" min="0" max="1" step=".05" data-fx="beatFlash" value="${S.fx.beatFlash || 0}">`)}
    <div class="hint" style="margin-bottom:10px">${beatPoints().length ? `${beatPoints().length} beats found — cuts snap to them.` : 'Add music, then Detect beats.'}</div>
    <h3>Auto-reframe</h3>
    <div class="row"><button class="small" id="bReframe">Follow the face (all clips)</button></div>
    <div class="hint" style="margin-bottom:10px">For wide (16:9) clips in a vertical video: pans to keep the speaker in frame. Uses face AI (internet the first time).</div>`;
}
function wireTemplates(el) {
  el.querySelectorAll('[data-tpl]').forEach(c => c.onclick = e => {
    const n = c.dataset.tpl;
    if (e.target.hasAttribute('data-tpldel')) { const all = userTemplates(); delete all[n]; localStorage.setItem('pcam.templates', JSON.stringify(all)); renderInspector(); return; }
    status(applyTemplate(n));
  });
  el.querySelectorAll('[data-fx]').forEach(i => i.oninput = () => { snap(); S.fx[i.dataset.fx] = +i.value; draw(); save(); });
  $('#bBeats').onclick = async () => { status(await runBeats()); renderInspector(); };
  $('#bCutBeat').onclick = () => status(cutToBeat());
  $('#bReframe').onclick = () => autoReframe().then(status);
}

/* ================= auto-reframe (keep the face in frame by animating pan) ================= */
async function frameAt(t) {
  seek(t); const c = clipAt(t), a = c && assets[c.asset];
  if (a && a.el && a.type === 'video') await new Promise(r => { if (!a.el.seeking && Math.abs(a.el.currentTime - srcAt(c, t - c._s)) < .05) return r(); a.el.addEventListener('seeked', r, { once: true }); setTimeout(r, 1500); });
  draw();
}
async function autoReframe(list) {
  list = list || S.clips; if (!list.length) return 'No clips.';
  if (typeof loadFaces !== 'function') return 'Face AI not available.';
  stop(); busy('Loading face AI…'); await loadFaces();
  if (faceState !== 'ready') { busy(false); return 'Could not load face AI (needs internet the first time).'; }
  snap(true); layout(); let done = 0;
  for (const c of list) {
    const a = assets[c.asset]; if (!a || !a.el || c.freeze) continue;
    const saved = { panX: c.panX, kf: c.kf && c.kf.panX }; c.panX = 0; if (c.kf) delete c.kf.panX;
    const ew = (((c.rotate || 0) % 180) ? a.h : a.w), eh = (((c.rotate || 0) % 180) ? a.w : a.h);
    const s = Math.max(W / ew, H / eh) * (c.zoom || 1), room = Math.abs(ew * s - W) / 2;
    if (room < 2) { c.panX = saved.panX; if (saved.kf) (c.kf = c.kf || {}).panX = saved.kf; continue; }
    const len = clipLen(c), pts = [];
    for (let l = 0; l < len; l += .5) {
      busy(`Reframing clip ${S.clips.indexOf(c) + 1}… ${Math.round(l / len * 100)}%`);
      await frameAt(c._s + l); faceFrame = -1; const f = detectFaces();
      const big = f.slice().sort((p, q) => q.w * q.h - p.w * p.h)[0];
      pts.push([l, big ? clamp((W / 2 - big.x) / room, -1, 1) : null]);
    }
    // fill gaps, smooth, then keyframe
    let lastV = 0; pts.forEach(p => { if (p[1] == null) p[1] = lastV; else lastV = p[1]; });
    const sm = pts.map((p, i) => { const w = pts.slice(Math.max(0, i - 2), i + 3); return [+p[0].toFixed(2), +(w.reduce((s2, q) => s2 + q[1], 0) / w.length).toFixed(3)]; });
    const kept = sm.filter((p, i) => i === 0 || i === sm.length - 1 || Math.abs(p[1] - sm[i - 1][1]) > .02);
    c.kf = c.kf || {}; c.kf.panX = kept.length > 1 ? kept : undefined; if (!c.kf.panX) { delete c.kf.panX; c.panX = kept[0] ? kept[0][1] : 0; }
    done++;
  }
  busy(false); seek(0); renderAll(); save();
  return done ? `Reframed ${done} clip(s) to follow the face.` : 'Nothing to reframe (clips already fit the frame).';
}

/* ================= inspector additions ================= */
const _riExtras = renderInspector;
renderInspector = function () {
  _riExtras();
  const el = $('#inspector'), o = findSel();
  if (!o) {
    const anchor = [...el.querySelectorAll('h3')].find(h => h.textContent.startsWith('Add text'));
    if (anchor) { anchor.insertAdjacentHTML('beforebegin', templatesPanel()); wireTemplates(el); }
    return;
  }
  if (sel.kind === 'clip' || sel.kind === 'aud') {
    const box = document.createElement('div'); box.innerHTML = audioFxPanel(o);
    const anchor = sel.kind === 'clip' ? [...el.querySelectorAll('h3')].find(h => h.textContent === 'Effects') : null;
    if (anchor) anchor.before(box); else el.appendChild(box);
    wireGeneric(box);
    if (sel.kind === 'aud') {
      const b = document.createElement('div'); b.className = 'row';
      b.innerHTML = `<button class="small" id="bBeatsA">${o.beats ? `♩ ${o.bpm} BPM — detect again` : 'Detect beats'}</button>`;
      box.appendChild(b); $('#bBeatsA').onclick = async () => { status(await runBeats()); renderInspector(); };
    }
  }
  if (sel.kind === 'text') {
    const anim = el.querySelector('[data-k="anim"]');
    if (anim) {
      const row = document.createElement('div'); row.innerHTML = field('Out animation', `<select data-k="animOut">${Object.entries(ANIMS_OUT).map(([k, v]) => `<option value="${k}" ${(o.animOut || 'none') === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`);
      anim.closest('.row').after(row); wireGeneric(row);
    }
  }
  if (sel.kind === 'clip' || sel.kind === 'text') {
    const b = document.createElement('div'); b.className = 'row'; b.innerHTML = '<button class="small" id="bSaveTpl">★ Save as template</button>' + (sel.kind === 'clip' ? '<button class="small" id="bReframe1">Follow face</button>' : '');
    el.appendChild(b); $('#bSaveTpl').onclick = () => status(saveTemplate());
    if ($('#bReframe1')) $('#bReframe1').onclick = () => autoReframe([o]).then(status);
  }
};

/* ================= commands ================= */
const langRe = Object.keys(LANG_NAMES).join('|');
CMDS.unshift(
  [/^(detect|find) (the )?beats?$/, () => { runBeats().then(r => { status(r); cmdLog.unshift({ q: '', a: r, ok: true }); renderCmdLog(); }); return 'Finding the beat…'; }],
  [/^(cut|cuts|sync|snap cuts?) (to|on) (the )?beats?( every (\d+))?$/, m => cutToBeat(+(m[5] || 1))],
  [/^(beat )?(zoom )?pulse( on the beat)?( (on|off|\d*\.?\d+))?$/, m => { const v = m[5] === 'off' ? 0 : m[5] && m[5] !== 'on' ? +m[5] : 1; snap(true); S.fx.beatPulse = v; draw(); save(); return v ? 'Zoom pulse on every beat.' : 'Beat pulse off.'; }],
  [/^beat flash( (on|off))?$/, m => { snap(true); S.fx.beatFlash = m[2] === 'off' ? 0 : .7; save(); return 'Beat flash ' + (S.fx.beatFlash ? 'on.' : 'off.'); }],
  [/^(say|speak|voiceover|voice over|tts)[:\s]+(.+)$/, (m, t, raw) => { const txt = raw.replace(/^\s*\S+(\s+over)?[:\s]+/i, ''); speak(txt).then(r => { status(r); cmdLog.unshift({ q: '', a: r, ok: true }); renderCmdLog(); }); return 'Making AI voice…'; }],
  [/^(read|voice|narrate) (the |my )?script( aloud| out loud)?$/, () => { speakScript(); return 'Reading your script with the AI voice…'; }],
  [new RegExp(`^(translate|translated) (the )?captions?( to| into)? (${langRe})$`), m => { translateCaptions(LANG_NAMES[m[4]]).then(r => { status(r); cmdLog.unshift({ q: '', a: r, ok: true }); renderCmdLog(); }); return 'Translating captions…'; }],
  [/^(english captions|captions in english|translate (speech|audio) to english)$/, () => { capStyle().toEnglish = true; autoCaptions(); return 'Making English captions from the speech…'; }],
  [/^(eq )?(more |boost )?bass( (up|boost|more))?$/, (m, t) => each(targetClips(t), c => c.eqLow = Math.min(15, (c.eqLow || 0) + 4), 'More bass.')],
  [/^(less|cut|reduce) bass$/, (m, t) => each(targetClips(t), c => c.eqLow = Math.max(-15, (c.eqLow || 0) - 4), 'Less bass.')],
  [/^(more |boost )treble|brighter (audio|sound|voice)$/, (m, t) => each(targetClips(t), c => c.eqHigh = Math.min(15, (c.eqHigh || 0) + 4), 'More treble.')],
  [/^(remove|reduce|cut|clean) (the )?(noise|hiss|hum|background noise)$|^denoise$/, (m, t) => each(targetClips(t), c => c.denoise = Math.min(1, (c.denoise || 0) + .5), 'Noise reduced (rumble + hiss filtered).')],
  [/^(enhance|clean up|improve) (the )?(voice|audio|speech)$|^voice enhance$/, (m, t) => each(targetClips(t), c => c.enhance = true, 'Voice enhanced.')],
  [new RegExp(`^(${Object.keys(VOICE_FX).filter(k => k !== 'none').join('|')}|phone call|old radio|big hall|deep|thin) (voice|effect|sound|audio)$|^voice (effect )?(off|none)$`), (m, t) => {
    const map = { 'phone call': 'phone', 'old radio': 'radio', 'big hall': 'hall', deep: 'deep', thin: 'chipmunk' }; const k = m[1] ? (map[m[1]] || m[1]) : 'none';
    return each(targetClips(t), c => c.voiceFx = k, `Voice effect: ${VOICE_FX[k]}.`);
  }],
  [/^(auto[- ]?reframe|reframe|follow (the )?(face|speaker|person))$/, (m, t) => { autoReframe(/\ball\b/.test(t) || !sel ? null : targetClips(t)).then(r => { status(r); cmdLog.unshift({ q: '', a: r, ok: true }); renderCmdLog(); }); return 'Reframing…'; }],
  [/^(template|apply template|use template) (.+)$/, m => { const all = [...Object.keys(BUILTIN_TEMPLATES), ...Object.keys(userTemplates())]; const n = all.find(k => k.toLowerCase() === m[2].trim()) || all.find(k => k.toLowerCase().startsWith(m[2].trim())); return n ? applyTemplate(n) : 'Templates: ' + all.join(', ') + '.'; }],
  [/^save (as )?(a )?template( (.+))?$/, (m, t, raw) => saveTemplate((raw.match(/template\s+(.+)$/i) || [])[1])],
  [new RegExp(`^(text )?(animation|animate|anim) (${Object.keys(ANIMS).join('|')}|slide from side)$`), (m, t) => { const k = m[3] === 'slide from side' ? 'slideleft' : m[3]; return each(targetTexts(t), L => L.anim = k, `Text animation: ${ANIMS[k]}.`, true); }],
  [new RegExp(`^(text )?(out animation|animate out|exit) (${Object.keys(ANIMS_OUT).join('|')})$`), (m, t) => each(targetTexts(t), L => L.animOut = m[3], `Out animation: ${ANIMS_OUT[m[3]]}.`, true)],
);
