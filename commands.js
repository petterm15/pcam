/* PCAM — Script panel + Command box.
   The command box understands plain-English edit commands on the device (no AI tokens needed).
   Anything it can't do is saved as a review note so you can "Send to Claude" later. */
'use strict';

/* ---------------- helpers ---------------- */
const NUM = '(\\d+:\\d+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
function parseTime(str) {
  if (str == null) return null;
  const m = String(str).match(/^(\d+):(\d+(?:\.\d+)?)$/); if (m) return +m[1] * 60 + +m[2];
  return isNaN(+str) ? null : +str;
}
const timeAfter = (txt, words) => { const m = txt.match(new RegExp(`(?:${words})\\s+${NUM}`)); return m ? parseTime(m[1]) : null; };
function targetClips(txt) {
  layout();
  if (/\b(all|every|everything|whole video|all clips)\b/.test(txt)) return S.clips;
  const n = txt.match(/clip\s*(\d+)/); if (n) return S.clips[+n[1] - 1] ? [S.clips[+n[1] - 1]] : [];
  if (sel && sel.kind === 'clip' && findSel()) return [findSel()];
  const c = clipAt(T); return c ? [c] : [];
}
function targetTexts(txt) {
  if (/\b(all|every)\b/.test(txt)) return S.texts.filter(L => /caption/.test(txt) ? L.auto : true);
  if (sel && sel.kind === 'text' && findSel()) return [findSel()];
  const vis = S.texts.filter(L => T >= L.start && T <= L.end && !L.auto);
  if (vis.length) return vis;
  const any = S.texts.filter(L => T >= L.start && T <= L.end);
  if (any.length) return any;
  return S.texts.filter(L => !L.auto).slice(-1);
}
const COLORS = { white: '#ffffff', black: '#000000', yellow: '#ffd23d', red: '#ff3b30', blue: '#3d8bff', green: '#3ecf6e', pink: '#ff5fa2', orange: '#ff8a1f', purple: '#9b5cff', gold: '#e9c98b', grey: '#9a9a9a', gray: '#9a9a9a', cream: '#f3f3e8' };
const colorIn = txt => { const hex = txt.match(/#[0-9a-f]{6}\b/i); if (hex) return hex[0]; const k = Object.keys(COLORS).find(c => new RegExp(`\\b${c}\\b`).test(txt)); return k ? COLORS[k] : null; };
const quoted = raw => { const m = raw.match(/["“”'‘’](.+?)["“”'‘’]/); return m ? m[1] : null; };
const pct = txt => { const m = txt.match(/(\d+(?:\.\d+)?)\s*%/); return m ? +m[1] / 100 : null; };

/* ---------------- the command list ---------------- */
// each: [regex, handler(match, txt, raw) -> message string | false]
const CMDS = [
  [/^(help|\?|what can you do|commands)$/, () => { showHelp(); return 'Here is what I understand ↓'; }],
  [/^undo$/, () => { undo(); return 'Undone.'; }],
  [/^redo$/, () => { redo(); return 'Redone.'; }],
  [/^(play|start playing|preview)$/, () => { play(); return 'Playing.'; }],
  [/^(pause|stop)$/, () => { stop(); return 'Paused.'; }],
  [new RegExp(`^(?:go to|jump to|seek to|go|seek)\\s+(start|beginning|end|${NUM})`), m => { stop(); seek(m[1] === 'start' || m[1] === 'beginning' ? 0 : m[1] === 'end' ? total() : parseTime(m[1])); return `Playhead at ${fmt(T)}.`; }],
  [/^export|^render|^save (the )?video/, () => { exportVideo(); return 'Exporting…'; }],
  [/^save( project)?$/, () => { saveProjectFile(); return 'Project file saved.'; }],
  [/(format|aspect|make it)\s*(9:16|16:9|1:1|4:5|tiktok|reels?|shorts|youtube|square|feed|vertical|horizontal|landscape)/, m => {
    const map = { tiktok: '9:16', reel: '9:16', reels: '9:16', shorts: '9:16', vertical: '9:16', youtube: '16:9', horizontal: '16:9', landscape: '16:9', square: '1:1', feed: '4:5' };
    S.aspect = map[m[2]] || m[2]; $('#aspect').value = S.aspect; resize(); return `Format set to ${S.aspect}.`;
  }],
  // ---- cutting
  [/(cut|remove) (the )?(silences?|pauses?|dead air)/, () => { cutSilences(); return 'Cutting silences…'; }],
  [new RegExp(`(?:delete|remove|cut out|cut)\\s+(?:from\\s+)?${NUM}\\s*(?:s|sec|seconds)?\\s*(?:to|-|until|till)\\s*${NUM}`), m => removeRange(parseTime(m[1]), parseTime(m[2]))],
  [new RegExp(`^(?:cut|split)(?:\\s+(?:at|here))?(?:\\s+${NUM})?`), m => { if (m[1]) seek(parseTime(m[1])); const before = S.clips.length + S.texts.length + S.audio.length; split(); return (S.clips.length + S.texts.length + S.audio.length) > before ? `Split at ${fmt(T)}.` : 'Nothing to split there.'; }],
  [/^(delete|remove)( this| clip| it| selected)?$/, () => { if (!sel) { const c = clipAt(T); if (c) sel = { kind: 'clip', id: c.id }; } if (!sel) return false; del(); return 'Deleted.'; }],
  [new RegExp(`trim (?:the )?start(?: to| at)?(?:\\s+${NUM})?`), m => { if (m[1]) seek(parseTime(m[1])); trimToPlayhead('start'); return 'Trimmed the start.'; }],
  [new RegExp(`trim (?:the )?end(?: to| at)?(?:\\s+${NUM})?`), m => { if (m[1]) seek(parseTime(m[1])); trimToPlayhead('end'); return 'Trimmed the end.'; }],
  [new RegExp(`freeze(?: frame)?(?:.*?for\\s+${NUM})?`), m => { freezeFrame(); const f = findSel(); if (m[1] && f && f.freeze) f.hold = parseTime(m[1]); return 'Freeze frame added.'; }],
  // ---- speed
  [/(slow[ -]?mo(tion)?|slow (it )?down)/, (m, t) => each(targetClips(t), c => c.speed = .5, 'Slow motion (0.5x).')],
  [/(speed|faster|fast|make it)\s*(?:up|to)?\s*(\d+(?:\.\d+)?)\s*x/, (m, t) => each(targetClips(t), c => c.speed = +m[2], `Speed ${m[2]}x.`)],
  [/(normal|reset) speed/, (m, t) => each(targetClips(t), c => c.speed = 1, 'Normal speed.')],
  // ---- looks + colour
  [/(no look|remove (the )?(look|filter|grade)|original colou?rs?)/, (m, t) => each(targetClips(t), c => { c.look = 'none'; COLOR_KEYS.forEach(k => delete c[k]); }, 'Look removed.')],
  [/(b&w|b ?and ?w|black (and|&) white|monochrome|greyscale|grayscale)/, (m, t) => each(targetClips(t), c => c.look = 'mono', 'Black & white look.')],
  [/(warm film|vhs|camcorder|tokyo|night look|red wash|faded|punchy)/, (m, t) => {
    const k = { 'warm film': 'warm', vhs: 'vhs', camcorder: 'vhs', tokyo: 'night', 'night look': 'night', 'red wash': 'red', faded: 'faded', punchy: 'punchy' }[m[1]];
    return each(targetClips(t), c => c.look = k, `${LOOKS[k].label} look.`);
  }],
  [/(brighter|lighter|darker|more exposure|less exposure)/, (m, t) => each(targetClips(t), c => c.bright = clamp((c.bright || 0) + (/dark|less/.test(m[1]) ? -.1 : .1), -.5, .5), 'Exposure adjusted.')],
  [/(more|less|lower|higher|increase|decrease) contrast/, (m, t) => each(targetClips(t), c => c.contrast = clamp((c.contrast || 0) + (/less|lower|decrease/.test(m[1]) ? -.1 : .1), -.5, .8), 'Contrast adjusted.')],
  [/(more saturated|more saturation|more colou?r|less saturated|less saturation|less colou?r|desaturate|saturate)/, (m, t) => each(targetClips(t), c => c.sat = clamp((c.sat || 0) + (/less|desat/.test(m[1]) ? -.2 : .2), -1, 1), 'Saturation adjusted.')],
  [/(warmer|cooler|colder)/, (m, t) => each(targetClips(t), c => c.temp = clamp((c.temp || 0) + (m[1] === 'warmer' ? .15 : -.15), -1, 1), 'Temperature adjusted.')],
  [/(faded|lift (the )?blacks|matte)/, (m, t) => each(targetClips(t), c => c.fade = clamp((c.fade || 0) + .15, 0, .8), 'Blacks lifted.')],
  // ---- transform + effects
  [/(zoom|push) ?in( slowly)?$|slow push|ken burns/, (m, t) => each(targetClips(t), c => { c.zoom = c.zoom || 1; c.zoomEnd = +(c.zoom * 1.2).toFixed(2); }, 'Slow push-in.')],
  [/zoom ?out$/, (m, t) => each(targetClips(t), c => { c.zoomEnd = c.zoom || 1; c.zoom = +((c.zoom || 1) * 1.2).toFixed(2); }, 'Slow zoom out.')],
  [/zoom\s*(\d+(?:\.\d+)?)/, (m, t) => each(targetClips(t), c => { c.zoom = +m[1]; c.zoomEnd = null; }, `Zoom ${m[1]}x.`)],
  [/(no zoom|reset zoom)/, (m, t) => each(targetClips(t), c => { c.zoom = 1; c.zoomEnd = null; c.kenburns = false; }, 'Zoom reset.')],
  [/(fit|letterbox|black bars|don'?t crop)/, (m, t) => each(targetClips(t), c => c.fit = 'fit', 'Fit to frame.')],
  [/(blur(red)? background|blurry background|blur fill)/, (m, t) => each(targetClips(t), c => c.fit = 'blur', 'Fit with blurred background.')],
  [/(fill|crop to fill|full ?screen)/, (m, t) => each(targetClips(t), c => c.fit = 'cover', 'Fill the frame.')],
  [/(no |remove |stop )?(camera )?shake/, (m, t) => each(targetClips(t), c => c.shake = m[1] ? 0 : .4, m[1] ? 'Shake off.' : 'Camera shake on.')],
  [/(no |remove )?(rgb split|chromatic|glitch effect)/, (m, t) => each(targetClips(t), c => c.rgb = m[1] ? 0 : .5, m[1] ? 'RGB split off.' : 'RGB split on.')],
  [/(no |remove |un)?blur( it| the video| clip)?$/, (m, t) => each(targetClips(t), c => c.blurAmt = m[1] ? 0 : 8, m[1] ? 'Blur off.' : 'Blurred.')],
  [/(mirror|flip)( it| horizontal(ly)?)?$/, (m, t) => each(targetClips(t), c => c.flipX = !c.flipX, 'Flipped.')],
  [/flip vertical(ly)?|upside down/, (m, t) => each(targetClips(t), c => c.flipY = !c.flipY, 'Flipped vertically.')],
  [/rotate\s*(-?\d+)?/, (m, t) => each(targetClips(t), c => c.rotate = (((c.rotate || 0) + (+m[1] || 90)) + 540) % 360 - 180, 'Rotated.')],
  // ---- transitions
  [/(no transition|hard cut)/, (m, t) => each(targetClips(t), c => c.transition = 'cut', 'Transition removed.')],
  [/(fade|flash|dip|glitch|zoom|whip|slide|spin)\s*(out|at the end|ending)/, (m, t) => {
    const k = { fade: 'fade', flash: 'flash', dip: 'dipw', glitch: 'glitch', zoom: 'zoom' }[m[1]] || 'fade';
    return each(targetClips(t), c => c.outro = k, `Out: ${OUTROS[k]}.`);
  }],
  [/(flash|fade|dip|zoom punch|zoom out|whip|slide left|slide up|slide|spin|glitch)\s*(in|transition)/, (m, t) => {
    const k = { flash: 'flash', fade: 'fade', dip: 'dipw', 'zoom punch': 'zoom', 'zoom out': 'zoomout', whip: 'whip', 'slide left': 'slidel', 'slide up': 'slideu', slide: 'slidel', spin: 'spin', glitch: 'glitch' }[m[1]];
    return each(targetClips(t), c => c.transition = k, `Transition: ${TRANSITIONS[k]}.`);
  }],
  // ---- audio
  [/^(un ?mute|sound on)/, (m, t) => each(targetClips(t), c => c.mute = false, 'Sound on.')],
  [/^mute( clip| this| all)?$/, (m, t) => each(targetClips(t), c => c.mute = true, 'Muted.')],
  [/music (volume|louder|quieter|down|up)|(louder|quieter) music/, (m, t) => {
    if (!S.audio.length) return 'There is no music yet — press ♪ Music to add some.';
    const p = pct(t); S.audio.forEach(x => x.volume = p != null ? p : clamp((x.volume ?? 1) * (/louder|up/.test(t) ? 1.3 : .7), 0, 2)); return 'Music volume changed.';
  }],
  [/(fade (the )?music|music fade)/, () => { S.audio.forEach(x => { x.fadeIn = 1; x.fadeOut = 2; }); return S.audio.length ? 'Music fades in and out.' : 'No music on the timeline.'; }],
  [/duck (the )?music|music under (the )?voice/, () => { S.audio.forEach(x => x.duck = .6); return S.audio.length ? 'Music ducks under speech (needs captions).' : 'No music on the timeline.'; }],
  [/volume\s*(\d+)\s*%?|(louder|quieter)$/, (m, t) => each(targetClips(t), c => c.volume = m[1] ? +m[1] / 100 : clamp((c.volume ?? 1) * (m[2] === 'louder' ? 1.3 : .7), 0, 2), 'Volume changed.')],
  [/record (a )?voice ?over|voice ?over/, () => { startVoiceover(); return 'Recording voiceover…'; }],
  [/^add (some )?(music|song|sound|sfx|audio)/, () => { $('#bMusic').click(); return 'Pick a music / sound file…'; }],
  // ---- whole video fx
  [/(no |remove )?(film )?grain/, m => { S.fx.grain = m[1] ? 0 : .5; return m[1] ? 'Grain off.' : 'Film grain on.'; }],
  [/(no |remove )?vignette/, m => { S.fx.vignette = m[1] ? 0 : .5; return m[1] ? 'Vignette off.' : 'Vignette on.'; }],
  [/(no |remove )?(cinema bars|letterbox bars|cinematic bars|bars)/, m => { S.fx.letterbox = m[1] ? 0 : .6; return m[1] ? 'Bars off.' : 'Cinema bars on.'; }],
  // ---- captions
  [/^(generate|add|make|auto) (auto[- ]?)?captions|^captions$|transcribe/, () => { autoCaptions(); return 'Generating captions…'; }],
  [/(fix|correct) captions( (with|from) (the )?script)?/, () => fixCaptionsFromScript()],
  [/captions? (bigger|larger|smaller)/, m => { restyleCaptions({ size: Math.round(capStyle().size * (m[1] === 'smaller' ? .85 : 1.15)) }); return 'Captions resized.'; }],
  [/captions? (up|higher|down|lower)/, m => { restyleCaptions({ y: clamp(capStyle().y + (/up|higher/.test(m[1]) ? -.05 : .05), .05, .95) }); return 'Captions moved.'; }],
  [/captions? (font|in)\s+(.+)/, m => { const f = FONTS.find(x => x.toLowerCase() === m[2].trim()); if (!f) return `Fonts: ${FONTS.join(', ')}.`; restyleCaptions({ font: f }); return `Caption font: ${f}.`; }],
  [/captions? .*(colou?r|white|yellow|red|blue|green|pink|orange|purple|black|gold|#)/, (m, t) => { const c = colorIn(t); if (!c) return false; restyleCaptions(/highlight/.test(t) ? { hl: c } : { color: c }); return 'Caption colour changed.'; }],
  [/captions? (uppercase|caps|all caps)/, () => { restyleCaptions({ upper: true }); return 'Captions in UPPERCASE.'; }],
  [/captions? (behind|behind (the )?subject)/, () => { restyleCaptions({ behind: true }); return 'Captions behind the subject.'; }],
  [/(\d) words? (per|a) caption/, m => { capStyle().maxWords = +m[1]; if (S.texts.some(x => x.auto)) rebuildCaptions(); return `${m[1]} words per caption.`; }],
  // ---- text
  [/text (bigger|larger|smaller)|(bigger|larger|smaller) text|make (the )?text (bigger|larger|smaller)/, (m, t) => each(targetTexts(t), L => L.size = Math.round(L.size * (/smaller/.test(t) ? .85 : 1.15)), 'Text resized.', true)],
  [/text (up|higher|down|lower|left|right|cent(er|re)|middle|top|bottom)|move (the )?text (up|down|left|right|to the (top|bottom|middle|cent(er|re)))/, (m, t) => each(targetTexts(t), L => {
    if (/top/.test(t)) L.y = .15; else if (/bottom/.test(t)) L.y = .82; else if (/cent|middle/.test(t)) { L.x = .5; L.y = .5; }
    else if (/up|higher/.test(t)) L.y = clamp(L.y - .05, 0, 1); else if (/down|lower/.test(t)) L.y = clamp(L.y + .05, 0, 1);
    else if (/left/.test(t)) L.x = clamp(L.x - .05, 0, 1); else if (/right/.test(t)) L.x = clamp(L.x + .05, 0, 1);
  }, 'Text moved.', true)],
  [/text (font|in)\s+(.+)|font\s+(.+)/, (m, t) => { const name = (m[2] || m[3]).trim(); const f = FONTS.find(x => x.toLowerCase() === name); if (!f) return `Fonts: ${FONTS.join(', ')}.`; return each(targetTexts(t), L => L.font = f, `Font: ${f}.`, true); }],
  [/text .*(colou?r|white|yellow|red|blue|green|pink|orange|purple|black|gold|#)/, (m, t) => { const c = colorIn(t); return c ? each(targetTexts(t), L => L.color = c, 'Text colour changed.', true) : false; }],
  [/text (behind|behind (the )?subject|behind (the )?person)/, (m, t) => each(targetTexts(t), L => { L.behind = true; loadSegmenter(); }, 'Text behind the subject.', true)],
  [/text (in front|on top)/, (m, t) => each(targetTexts(t), L => L.behind = false, 'Text in front.', true)],
  [/text (italic|bold|uppercase)/, (m, t) => each(targetTexts(t), L => { if (m[1] === 'italic') L.italic = !L.italic; if (m[1] === 'bold') L.weight = 900; if (m[1] === 'uppercase') L.text = L.text.toUpperCase(); }, 'Text styled.', true)],
  [/text (shadow|outline|glow|box)/, (m, t) => each(targetTexts(t), L => { if (m[1] === 'shadow') L.shadow = L.shadow ? 0 : 12; if (m[1] === 'outline') L.stroke = L.stroke ? 0 : 5; if (m[1] === 'glow') { L.glow = !L.glow; L.shadow = L.glow ? 18 : 0; } if (m[1] === 'box') L.bg = L.bg === 'box' ? 'none' : 'box'; }, 'Text styled.', true)],
  [new RegExp(`text (?:for|lasts?)\\s+${NUM}`), (m, t) => each(targetTexts(t), L => L.end = L.start + parseTime(m[1]), 'Text length changed.', true)],
  [/(delete|remove) (the )?text/, (m, t) => { const ids = new Set(targetTexts(t).map(L => L.id)); if (!ids.size) return false; S.texts = S.texts.filter(L => !ids.has(L.id)); sel = null; return 'Text removed.'; }],
  [/^(?:add|put|write|type|show)\s+(?:a\s+|the\s+)?(text|title|caption|heading|words?)?\s*[:\-]?\s*(.+)|^(title|text)\s*:\s*(.+)/, (m, t, raw) => {
    let words = quoted(raw) || raw.replace(/^(?:(?:add|put|write|type|show)\s+(?:a\s+|the\s+)?)?(text|title|caption|heading|words?)?\s*[:\-]?\s*/i, '').replace(/\s+(at|for|from)\s+[\d:.]+\s*(s|sec|seconds)?.*$/i, '').trim();
    if (!words) return false;
    const at = timeAfter(t, 'at|from'); if (at != null) seek(at);
    const preset = /title|heading/.test(m[1] || m[3] || '') ? 'Title box' : /behind/.test(t) ? 'Behind subject' : 'Caption';
    const L = addText(preset, { text: words }); const d = timeAfter(t, 'for'); if (d) L.end = L.start + d;
    return `Added “${words}” at ${fmt(L.start)}.`;
  }],
  // ---- script
  [/script (to|as|into) (text|titles?|captions?|on screen)|use (the |my )?script/, () => scriptToText()],
  [/teleprompter/, () => { toggleTeleprompter(); return 'Teleprompter ' + (prompterOn ? 'on.' : 'off.'); }],
  // ---- selection
  [/select clip (\d+)|clip (\d+)$/, m => { const c = S.clips[+(m[1] || m[2]) - 1]; if (!c) return false; layout(); sel = { kind: 'clip', id: c.id }; seek(c._s); return `Clip ${m[1] || m[2]} selected.`; }],
  [/next clip/, () => { layout(); const c = S.clips.find(c => c._s > T + .01); if (!c) return 'That was the last clip.'; sel = { kind: 'clip', id: c.id }; seek(c._s); return 'Next clip.'; }],
  [/(previous|prev|last) clip/, () => { layout(); const cur = clipAt(T); const i = S.clips.indexOf(cur); const c = S.clips[Math.max(0, i - 1)]; if (!c) return false; sel = { kind: 'clip', id: c.id }; seek(c._s); return 'Previous clip.'; }],
  // ---- notes
  [/^note[:\s]+(.+)/, (m, t, raw) => { addNote(raw.replace(/^note[:\s]+/i, '')); return 'Note added.'; }],
];

function each(list, fn, msg, isText) {
  if (!list.length) return isText ? 'No text here — select one or add text first.' : 'No clip here — import a clip or select one.';
  list.forEach(fn); return msg + (list.length > 1 ? ` (${list.length} ${isText ? 'texts' : 'clips'})` : '');
}
function removeRange(a, b) {
  if (a == null || b == null || b <= a) return false;
  seek(b); sel = null; split(); seek(a); split();
  layout(); const doomed = S.clips.filter(c => c._s >= a - .02 && c._e <= b + .02);
  if (!doomed.length) return 'Nothing to remove there.';
  S.clips = S.clips.filter(c => !doomed.includes(c)); sel = null; seek(a);
  if (S.texts.some(x => x.auto)) rebuildCaptions();
  return `Removed ${fmt(a)}–${fmt(b)} (${(b - a).toFixed(1)}s).`;
}

/* ---------------- run commands ---------------- */
const cmdLog = [];
function runCommand(input) {
  const parts = input.split(/\s*(?:;|\n|,? then |,? and then )\s*/i).map(x => x.trim()).filter(Boolean);
  if (!parts.length) return;
  snap(true);
  for (const raw of parts) {
    const txt = raw.toLowerCase().replace(/[.!]+$/, '').replace(/^(please |can you |could you |pcam,? )/, '').trim();
    let res = false;
    for (const [re, fn] of CMDS) { const m = txt.match(re); if (m) { try { res = fn(m, txt, raw); } catch (e) { console.error(e); res = 'Error: ' + e.message; } if (res !== false) break; } }
    if (res === false) {
      S.notes.push({ id: uid(), t: +T.toFixed(2), text: raw, done: false }); S.notes.sort((a, b) => a.t - b.t);
      res = 'Saved as a note for Claude (I can’t do that one on my own yet). Type “help” for what I can do.';
      cmdLog.unshift({ q: raw, a: res, ok: false });
    } else cmdLog.unshift({ q: raw, a: res, ok: true });
    status(res);
  }
  if (cmdLog.length > 30) cmdLog.length = 30;
  renderAll(); save(); renderCmdLog();
}
function renderCmdLog() {
  const el = $('#cmdLog'); if (!el) return;
  el.innerHTML = cmdLog.slice(0, 12).map(x => `<div class="cl ${x.ok ? '' : 'no'}"><b></b><span></span></div>`).join('');
  [...el.children].forEach((d, i) => { d.querySelector('b').textContent = '› ' + cmdLog[i].q; d.querySelector('span').textContent = cmdLog[i].a; });
}
function showHelp() {
  const ex = ['cut at 5', 'delete from 3 to 6', 'trim end at 12', 'freeze for 2s', 'speed 2x / slow motion', 'black and white / warmer / brighter / more contrast',
    'zoom in / zoom 1.4 / blur background', 'shake / rgb split / flip / rotate 90', 'flash in / glitch transition / fade out',
    'add text "Wait for it" at 2 for 3', 'teal and orange / lut noir / cross dissolve / reverse / scopes waveform', 'detect beats / cut to the beat / beat pulse', 'remove noise / enhance voice / robot voice / more bass', 'say: welcome back / read my script', 'translate captions to spanish / english captions', 'first draft / remove fillers / remove pauses / cut word "basically"', 'fix loudness / export srt / export gif / export audio / save cover Top 3 tips / share', 'stock city night', 'animation bounce / out animation fade / template cinematic / save as template / follow the face', 'add title How I edit', 'text bigger / text up / text yellow / font Anton / text behind subject',
    'generate captions / captions bigger / captions yellow / 2 words per caption / fix captions with script',
    'script to text / teleprompter', 'mute / volume 50% / music volume 30% / fade music / duck music / voiceover',
    'add whoosh / add boom at 3 / whoosh on every cut / pop on every text / remove sound effects',
    'search sounds crowd cheer (online library)',
    'grain / vignette / cinema bars', 'format 16:9 / tiktok / square', 'next clip / clip 3 / go to 0:12 / play / pause', 'cut silences / undo / export',
    'chain them: "cut at 5 then black and white then add text Hi"'];
  modal('Commands PCAM understands', 'Type these in the command box (works offline). Anything else is saved as a note for Claude.', ex.join('\n'), () => {});
}

/* ---------------- script ---------------- */
function scriptLines() { return (S.script || '').split('\n').map(x => x.trim()).filter(Boolean); }
function scriptToText() {
  const lines = scriptLines(); if (!lines.length) return 'Write your script first (Script panel).';
  S.texts = S.texts.filter(x => !x.fromScript);
  const words = lines.map(l => l.split(/\s+/).length), sumW = words.reduce((a, b) => a + b, 0);
  const span = layout() || sumW / 2.5;           // spread over the video, or ~150 words per minute
  const cs = capStyle(); let t = 0;
  lines.forEach((l, i) => {
    const d = span * words[i] / sumW;
    S.texts.push({ ...TEXT_DEFAULT, ...TEXT_PRESETS[cs.preset] || {}, ...pick(cs), id: uid(), fromScript: true, preset: cs.preset, text: l, start: t, end: t + d });
    t += d;
  });
  return `Placed ${lines.length} script lines on the video. Drag them on the timeline to fine-tune.`;
}
// replace mis-heard caption words with the words from your script (keeps Whisper's timing)
function fixCaptionsFromScript() {
  const script = (S.script || '').split(/\s+/).filter(Boolean);
  if (!script.length) return 'Write or paste your script first.';
  const ids = Object.keys(S.capSrc || {}).filter(id => S.capSrc[id] && S.capSrc[id].length);
  if (!ids.length) return 'Generate captions first, then fix them with the script.';
  const flat = []; ids.forEach(id => S.capSrc[id].forEach(w => flat.push(w)));
  const norm = w => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
  const A = flat.map(w => norm(w.w)), B = script.map(norm), n = A.length, m = B.length;
  if (n * m > 4e6) return 'Script is too long to align in one go — split it per clip.';
  // edit-distance alignment
  const D = Array.from({ length: n + 1 }, (_, i) => { const r = new Uint32Array(m + 1); r[0] = i; return r; });
  for (let j = 0; j <= m; j++) D[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1), D[i - 1][j] + 1, D[i][j - 1] + 1);
  let i = n, j = m, changed = 0; const extra = {};
  while (i > 0 && j > 0) {
    if (D[i][j] === D[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1)) { if (flat[i - 1].w !== script[j - 1]) { flat[i - 1].w = script[j - 1]; changed++; } i--; j--; }
    else if (D[i][j] === D[i][j - 1] + 1) { (extra[i - 1] = extra[i - 1] || []).unshift(script[j - 1]); j--; }   // word missing from transcript
    else i--;
  }
  for (const k in extra) if (flat[k]) { flat[k].w += ' ' + extra[k].join(' '); changed++; }
  rebuildCaptions();
  return changed ? `Fixed ${changed} caption words using your script.` : 'Captions already match your script.';
}
let prompterOn = false;
function toggleTeleprompter(force) {
  prompterOn = force ?? !prompterOn;
  const p = $('#prompter'); p.style.display = prompterOn ? 'block' : 'none';
  p.querySelector('div').textContent = S.script || 'Write your script in the Script panel.';
  $('#bPrompter') && $('#bPrompter').classList.toggle('acc', prompterOn);
}
function updatePrompter() {
  if (!prompterOn) return;
  const p = $('#prompter'), tot = Math.max(layout(), 1);
  p.scrollTop = (p.scrollHeight - p.clientHeight) * clamp(T / tot, 0, 1);
}
function updateScriptStats() {
  const w = (S.script || '').split(/\s+/).filter(Boolean).length;
  const st = $('#scriptStats'); if (st) st.textContent = w ? `${w} words · ~${Math.round(w / 2.5)}s spoken · video ${layout().toFixed(1)}s` : 'Paste or type your script — one line per caption / shot.';
}

/* ---------------- wiring ---------------- */
const cmdHist = []; let histI = -1;
$('#cmdIn').addEventListener('keydown', e => {
  e.stopPropagation();
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const v = e.target.value.trim(); if (!v) return; cmdHist.unshift(v); histI = -1; e.target.value = ''; runCommand(v); }
  else if (e.key === 'ArrowUp' && cmdHist.length) { histI = Math.min(cmdHist.length - 1, histI + 1); e.target.value = cmdHist[histI]; e.preventDefault(); }
  else if (e.key === 'ArrowDown') { histI = Math.max(-1, histI - 1); e.target.value = histI < 0 ? '' : cmdHist[histI]; e.preventDefault(); }
});
$('#cmdGo').onclick = () => { const v = $('#cmdIn').value.trim(); if (v) { cmdHist.unshift(v); $('#cmdIn').value = ''; runCommand(v); } };
$('#cmdHelp').onclick = showHelp;
const scriptIn = $('#scriptIn');
scriptIn.value = S.script || '';
scriptIn.addEventListener('keydown', e => e.stopPropagation());
scriptIn.addEventListener('input', () => { S.script = scriptIn.value; updateScriptStats(); if (prompterOn) toggleTeleprompter(true); save(); });
$('#bScriptText').onclick = () => { snap(true); const r = scriptToText(); status(r); renderAll(); save(); };
$('#bScriptFix').onclick = () => { snap(true); const r = fixCaptionsFromScript(); status(r); renderAll(); save(); };
$('#bPrompter').onclick = () => toggleTeleprompter();
updateScriptStats();
// keep the script box + teleprompter in step with undo / project loads / playback
const _afterLoad = afterLoad;
afterLoad = function () { _afterLoad(); scriptIn.value = S.script || ''; updateScriptStats(); };
(function loop() { updatePrompter(); requestAnimationFrame(loop); })();
setTimeout(() => { scriptIn.value = S.script || ''; updateScriptStats(); }, 500);
