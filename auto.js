/* PCAM — ✦ Make a video: “make a day in my life from my camera roll”, “bts recap from Dec 1 to Dec 7”.
   Reads the date each clip was filmed, keeps the ones from your dates, picks the liveliest moments
   and builds the edit in the style you asked for. Everything happens on your device. */
'use strict';

/* ---------------- video types ---------------- */
const AUTO_TYPES = {
  dayinlife: { label: 'Day in my life', emoji: '☀', len: 45, seg: [1.5, 2.6], title: 'a day in my life', titleStyle: 'Serif headline', stamps: 'time', trans: ['cut', 'cut', 'whip'], look: 'warm', pick: 'motion' },
  bts:       { label: 'BTS recap', emoji: '🎬', len: 60, seg: [1.2, 2.4], title: 'behind the scenes', titleStyle: 'Title box', stamps: 'day', dayTrans: 'flash', trans: ['cut'], fx: { grain: .15 }, pick: 'motion' },
  travel:    { label: 'Trip / travel', emoji: '✈', len: 60, seg: [1.4, 2.6], title: 'trip recap', titleStyle: 'Serif headline', stamps: 'day', dayTrans: 'whip', trans: ['cut', 'cut', 'whip'], look: 'warm', pick: 'motion' },
  recap:     { label: 'Week / month recap', emoji: '🗓', len: 45, seg: [1.1, 2.1], title: 'recap', titleStyle: 'Title box', stamps: 'day', dayTrans: 'flash', trans: ['cut'], pick: 'motion' },
  highlight: { label: 'Highlights / montage', emoji: '⚡', len: 30, seg: [.8, 1.6], title: '', titleStyle: 'Word pop', trans: ['cut', 'zoom', 'cut', 'glitch'], look: 'punchy', pick: 'motion', beat: true },
  cinematic: { label: 'Cinematic', emoji: '🎞', len: 60, seg: [3, 5], title: '', titleStyle: 'Serif headline', trans: ['dissolve'], fx: { letterbox: .8, grain: .25, vignette: .3 }, lut: 'Teal & orange', pick: 'steady', outro: 'fade' },
  vlog:      { label: 'Vlog', emoji: '🎙', len: 90, seg: [3, 7], title: 'vlog', titleStyle: 'Title box', stamps: 'day', trans: ['cut'], pick: 'even', keepSound: true },
  routine:   { label: 'Routine / GRWM', emoji: '🪞', len: 45, seg: [2, 3.5], title: 'my morning routine', titleStyle: 'Serif headline', stamps: 'time', trans: ['cut'], look: 'faded', pick: 'even' },
  photodump: { label: 'Photo dump', emoji: '📸', len: 25, seg: [.6, 1.2], title: 'photo dump', titleStyle: 'Title box', trans: ['cut'], pick: 'motion', photos: true, beat: true },
  event:     { label: 'Event / party', emoji: '🎉', len: 45, seg: [1.5, 3], title: 'the night', titleStyle: 'Serif headline', trans: ['cut', 'dissolve'], look: 'warm', pick: 'motion', outro: 'fade' },
  gym:       { label: 'Gym / sport', emoji: '🏋', len: 30, seg: [.8, 1.6], title: 'gym diaries', titleStyle: 'Word pop', trans: ['cut', 'zoom'], look: 'punchy', pick: 'motion', beat: true },
};
const AUTO_WORDS = [
  ['bts', /\bbts\b|behind[ -]the[ -]scenes|on set|set life|making[ -]of|shoot (?:week|day)/],
  ['dayinlife', /day in (?:a |my |the )?life|\bditl\b|daily vlog|\bmy day\b/],
  ['routine', /\bgrwm\b|get ready with me|routine/],
  ['travel', /travel|\btrip\b|holiday|vacation|getaway|road ?trip|abroad/],
  ['photodump', /photo ?dump|\bdump\b|slide ?show|photos? (?:video|montage)/],
  ['gym', /\bgym\b|workout|training|fitness|lifting|\brun(?:ning)?\b/],
  ['event', /birthday|wedding|party|concert|festival|graduation|\bevent\b|game ?day|night out/],
  ['cinematic', /cinematic|film look|moody|aesthetic/],
  ['vlog', /\bvlog\b|story ?time|talking/],
  ['highlight', /highlight|montage|hype|best (?:bits|moments|of)|sizzle|\breel\b/],
  ['recap', /recap|week in|month in|year in|weekly|monthly|rewind|wrap ?up/],
];
const EVENT_TITLES = [['birthday', 'birthday'], ['wedding', 'the wedding'], ['concert', 'concert night'], ['festival', 'festival'], ['graduation', 'graduation'], ['game', 'game day']];

/* ---------------- dates you say ---------------- */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const monIdx = s => MONTHS.indexOf(s.slice(0, 3));
const dayStart = (y, m, d) => Date.UTC(y, m, d);                 // dates are “wall time as filmed”, stored as UTC numbers
const dayEnd = (y, m, d) => Date.UTC(y, m, d, 23, 59, 59, 999);
const todayParts = () => { const n = new Date(); return [n.getFullYear(), n.getMonth(), n.getDate()]; };
const dayFirst = () => !/^en-US|^en-PH|^en-CA/i.test(navigator.language || '');   // 1/12 = 1 December outside the US
// one date mention → { y?, m?, d?, gran }
function scanDates(t) {
  const out = [], add = (i, len, v) => out.push({ i, end: i + len, ...v });
  let m;
  const re = [
    [/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, m => ({ y: +m[1], m: m[2] - 1, d: +m[3], gran: 'day' })],
    [/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b|\b(\d{1,2})\.(\d{1,2})\.(\d{2,4})\b/g, m => { if (m[4]) m = [m[0], m[4], m[5], m[6]]; let [a, b] = [+m[1], +m[2]]; if (!dayFirst() && a <= 12) [a, b] = [b, a]; else if (b > 12) [a, b] = [b, a]; if (b < 1 || b > 12 || a < 1 || a > 31) return null; return { y: m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : undefined, m: b - 1, d: a, gran: 'day' }; }],
    [new RegExp(`\\b${MON_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, 'g'), m => ({ y: m[3] ? +m[3] : undefined, m: monIdx(m[1]), d: +m[2], gran: 'day' })],
    [new RegExp(`\\b(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON_RE}(?:,?\\s+(\\d{4}))?\\b`, 'g'), m => ({ y: m[3] ? +m[3] : undefined, m: monIdx(m[2]), d: +m[1], gran: 'day' })],
    [new RegExp(`\\b(?:in |during |for |of |this |last )?${MON_RE}(?:\\s+(\\d{4}))?\\b`, 'g'), m => /^(may|mar)$/.test(m[1]) && !/^(in|during|of|this|last)/.test(m[0]) && !m[2] ? null : ({ y: m[2] ? +m[2] : undefined, m: monIdx(m[1]), gran: 'month', last: /^last/.test(m[0]) })],
    [/\bthe\s+(\d{1,2})(?:st|nd|rd|th)\b/g, m => ({ d: +m[1], gran: 'day' })],
    [/(?:\bto|\btil+|\buntil|\bthrough|\bthru|[-–—])\s*(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?:s\b|secs?|seconds?|mins?|minutes?|m\b|:|\/|-|x\b|%))/g, m => ({ d: +m[1], gran: 'day', bare: true, off: m[0].indexOf(m[1]) })],
    [/\b(today|yesterday)\b/g, m => { const [y, mo, d] = todayParts(); return { y, m: mo, d: d - (m[1] === 'yesterday' ? 1 : 0), gran: 'day', fixed: true }; }],
    [/\b(?:on |last |this )?(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|urday|sday)?\b/g, m => { const w = DAYS.indexOf(m[1].slice(0, 3)); const n = new Date(); const back = (n.getDay() - w + 7) % 7 + (/^last/.test(m[0]) && (n.getDay() - w + 7) % 7 === 0 ? 7 : 0); const d = new Date(n.getFullYear(), n.getMonth(), n.getDate() - back); return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), gran: 'day', fixed: true }; }],
  ];
  for (const [r, f] of re) { r.lastIndex = 0; while ((m = r.exec(t))) { const v = f(m); if (v) add(m.index + (v.off || 0), m[0].length - (v.off || 0), v); } }
  // keep the longest match where they overlap
  out.sort((a, b) => a.i - b.i || (b.end - b.i) - (a.end - a.i));
  const keep = []; for (const x of out) if (!keep.length || x.i >= keep[keep.length - 1].end) keep.push(x);
  return keep;
}
function fillYear(v) {
  const [ty, tm, td] = todayParts();
  if (v.y !== undefined) return v.y;
  const y = ty, cand = v.gran === 'month' ? Date.UTC(y, v.m, 1) : Date.UTC(y, v.m, v.d);
  return cand > Date.UTC(ty, tm, td) + 864e5 ? y - 1 : y;    // “December 1” in January means last December
}
// whole text → { from, to, label } (wall-time numbers), or null
function parseRange(text) {
  const t = ' ' + text.toLowerCase() + ' ', [ty, tm, td] = todayParts(), dow = (new Date().getDay() + 6) % 7;   // Monday = 0
  let m;
  if ((m = t.match(/\b(?:last|past|previous)\s+(\d+|few|couple(?: of)?)\s+(day|week|month)s?\b/))) {
    const n = /\d/.test(m[1]) ? +m[1] : m[1] === 'few' ? 3 : 2, k = m[2] === 'day' ? 1 : m[2] === 'week' ? 7 : 30;
    return { from: dayStart(ty, tm, td - n * k + 1), to: dayEnd(ty, tm, td), label: `last ${n} ${m[2]}s` };
  }
  if (/\b(?:this|the past|past) week\b/.test(t)) return { from: dayStart(ty, tm, td - dow), to: dayEnd(ty, tm, td), label: 'this week' };
  if (/\blast week\b/.test(t)) return { from: dayStart(ty, tm, td - dow - 7), to: dayEnd(ty, tm, td - dow - 1), label: 'last week' };
  if (/\b(?:this|the) weekend\b/.test(t)) { const sat = td - dow + 5; return dow >= 5 ? { from: dayStart(ty, tm, sat), to: dayEnd(ty, tm, sat + 1), label: 'this weekend' } : { from: dayStart(ty, tm, sat - 7), to: dayEnd(ty, tm, sat - 6), label: 'the weekend' }; }
  if (/\blast weekend\b/.test(t)) { const sat = td - dow + 5 - (dow >= 5 ? 7 : 7); return { from: dayStart(ty, tm, sat), to: dayEnd(ty, tm, sat + 1), label: 'last weekend' }; }
  if (/\bthis month\b/.test(t)) return { from: dayStart(ty, tm, 1), to: dayEnd(ty, tm, td), label: 'this month' };
  if (/\blast month\b/.test(t)) return { from: dayStart(ty, tm - 1, 1), to: dayEnd(ty, tm, 0), label: 'last month' };
  if (/\bthis year\b/.test(t)) return { from: dayStart(ty, 0, 1), to: dayEnd(ty, tm, td), label: 'this year' };
  if (/\blast year\b/.test(t)) return { from: dayStart(ty - 1, 0, 1), to: dayEnd(ty - 1, 11, 31), label: 'last year' };
  const ds = scanDates(t).filter(x => !x.bare);
  const all = scanDates(t);
  if (!all.length) return null;
  let a = all[0], b = all.length > 1 && /^\s*(?:to|til+|until|through|thru|and|up to|-|–|—)\s*(?:the\s+)?$/.test(t.slice(all[0].end, all[1].i)) ? all[1] : null;
  if (a.bare) return null;
  if (!ds.length) return null;
  // borrow the month / year a date leaves out from the other end of the range
  const fill = (x, o) => ({ ...x, m: x.m ?? (o && o.m !== undefined ? o.m : tm), y: x.y ?? (o && o.y) });
  if (b) { a = fill(a, b); b = fill(b, a); } else a = fill(a);
  const ya = fillYear(a);
  if (!b) {
    if (a.gran === 'month') { const y = a.last ? ya : ya; return { from: dayStart(y, a.m, 1), to: dayEnd(y, a.m + 1, 0), label: new Date(Date.UTC(y, a.m, 1)).toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' }) }; }
    return { from: dayStart(ya, a.m, a.d), to: dayEnd(ya, a.m, a.d), label: fmtDay(dayStart(ya, a.m, a.d)) };
  }
  let yb = b.y !== undefined ? b.y : fillYear(b), y1 = a.y !== undefined ? a.y : ya;
  let from = a.gran === 'month' ? dayStart(y1, a.m, 1) : dayStart(y1, a.m, a.d);
  let to = b.gran === 'month' ? dayEnd(yb, b.m + 1, 0) : dayEnd(yb, b.m, b.d);
  if (from > to && a.y === undefined) { y1--; from = a.gran === 'month' ? dayStart(y1, a.m, 1) : dayStart(y1, a.m, a.d); }
  if (from > to) [from, to] = [to - 864e5 + 1, from + 864e5 - 1];
  return { from, to, label: rangeLabel(from, to) };
}
const fmtDay = w => new Date(w).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' });
function rangeLabel(from, to) {
  const a = new Date(from), b = new Date(to);
  if (a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth()) return a.getUTCDate() === b.getUTCDate() ? fmtDay(from) : `${fmtDay(from)} – ${b.getUTCDate()}`;
  return `${fmtDay(from)} – ${fmtDay(to)}`;
}
function parseLength(t) {
  let m;
  if ((m = t.match(/\b(\d+(?:\.\d+)?)\s*-?\s*(s|secs?|seconds?|m|mins?|minutes?)\b(?!\s*ago)/))) return Math.round(+m[1] * (/^m/.test(m[2]) ? 60 : 1));
  if (/\b(?:a|one) minute\b|minute[- ]long/.test(t)) return 60;
  if (/\bhalf a minute\b/.test(t)) return 30;
  if (/\b(?:short|quick|tiktok length)\b/.test(t)) return 20;
  if (/\blong(?:er)?\b/.test(t)) return 120;
  return null;
}
function parseAuto(raw) {
  const t = raw.toLowerCase();
  const type = (AUTO_WORDS.find(([, r]) => r.test(t)) || [null])[0];
  const range = parseRange(t.replace(/\b\d+(?:\.\d+)?\s*-?\s*(?:s|secs?|seconds?|m|mins?|minutes?)\b/g, ' '));
  const len = parseLength(t);
  const aspect = /youtube|landscape|horizontal|16:9|widescreen/.test(t) ? '16:9' : /square|1:1/.test(t) ? '1:1' : /4:5|instagram post|feed post/.test(t) ? '4:5' : /tiktok|reels?|shorts|vertical|9:16|story/.test(t) ? '9:16' : null;
  const q = raw.match(/["“”']([^"“”']{2,60})["“”']/) || raw.match(/\b(?:called|titled|named)\s+(.{2,60})$/i);
  let title = q ? q[1].trim() : null;
  if (!title && type === 'event') { const e = EVENT_TITLES.find(([k]) => t.includes(k)); if (e) title = e[1]; }
  if (!title && type === 'routine') title = /night/.test(t) ? 'my night routine' : /grwm|get ready/.test(t) ? 'get ready with me' : null;
  const source = /camera ?roll|photo library|my photos|gallery|my phone|my videos|my footage|(?:search|look through|go through) my/.test(t) ? 'roll' : /imported|my clips|these clips|the clips i/.test(t) ? 'imported' : null;
  const mods = [/cinematic|film look|moody/.test(t) && type !== 'cinematic' && 'cine', /black and white|b ?& ?w|monochrome/.test(t) && 'mono', /vintage|vhs|retro|camcorder|old school/.test(t) && 'vhs'].filter(Boolean);
  return { type, range, len, aspect, title, source, mods };
}

/* ---------------- dates the clips were filmed ---------------- */
const latin1 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return s; };
const wallOf = ms => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()); };
async function qtDate(f) {
  let pos = 0, n = 0;
  while (pos + 8 <= f.size && n++ < 80) {
    const h = new DataView(await f.slice(pos, pos + 16).arrayBuffer());
    let size = h.getUint32(0); const type = String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7));
    if (size === 1 && h.byteLength >= 16) size = h.getUint32(8) * 2 ** 32 + h.getUint32(12); else if (size === 0) size = f.size - pos;
    if (size < 8) break;
    if (type === 'moov') {
      const buf = await f.slice(pos, pos + Math.min(size, 16e6)).arrayBuffer(), s = latin1(buf);
      // Apple / Android write the local date and time it was filmed, e.g. 2026-12-01T09:31:22+0000
      const iso = s.match(/(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/);
      if (iso && +iso[1] > 1995) return { wall: Date.UTC(+iso[1], iso[2] - 1, +iso[3], +iso[4], +iso[5], +iso[6]), src: 'meta' };
      const i = s.indexOf('mvhd');
      if (i > 0) {
        const dv = new DataView(buf, i + 4), v = dv.getUint8(0);
        const secs = v === 1 ? dv.getUint32(4) * 2 ** 32 + dv.getUint32(8) : dv.getUint32(4);
        const ms = (secs - 2082844800) * 1000;
        if (secs > 0 && ms > Date.UTC(1995, 0, 1) && ms < Date.now() + 864e5) return { wall: wallOf(ms), src: 'meta' };
      }
      return null;
    }
    pos += size;
  }
  return null;
}
async function mediaDate(f) {
  try {
    if (/^image\//.test(f.type) || /\.(jpe?g|hei[cf]|png|webp|avif|dng)$/i.test(f.name)) {
      const m = latin1(await f.slice(0, 262144).arrayBuffer()).match(/(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
      if (m && +m[1] > 1995) return { wall: Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]), src: 'meta' };
    } else if (/\.(mov|mp4|m4v|3gp)$/i.test(f.name) || /quicktime|mp4/.test(f.type)) {
      const r = await qtDate(f); if (r) return r;
    }
  } catch (e) { console.warn('date', f.name, e); }
  return { wall: wallOf(f.lastModified || Date.now()), src: 'file' };
}
const natKey = n => n.replace(/\d+/g, d => d.padStart(10, '0')).toLowerCase();
const isMediaName = n => /\.(mov|mp4|m4v|webm|mkv|3gp|jpe?g|png|webp|hei[cf]|avif)$/i.test(n) && !/^\./.test(n);

/* ---------------- the sheet ---------------- */
let autoOpt = { type: 'dayinlife', range: null, len: null, aspect: null, title: null }, autoSong = null, lastAuto = null;
const isTouch = matchMedia('(pointer:coarse)').matches;
document.body.insertAdjacentHTML('beforeend', `<div id="autoBg"><div id="autoBox" role="dialog" aria-label="Make a video"></div></div>
  <input type="file" id="autoFiles" multiple accept="video/*,image/*" class="fileIn"><input type="file" id="autoDir" webkitdirectory multiple class="fileIn"><input type="file" id="autoSongIn" accept="audio/*,video/*" class="fileIn">`);
$('#cmdGo').insertAdjacentHTML('beforebegin', '<button id="bAuto" class="small" title="Make a whole video from your camera roll — day in my life, BTS recap, trip, highlights…">✦ <span>Make a video</span></button>');
$('#bAuto').onclick = () => showAuto();
const dIn = w => w == null ? '' : new Date(w).toISOString().slice(0, 10);
const dOut = (s, end) => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return end ? dayEnd(y, m - 1, d) : dayStart(y, m - 1, d); };
function quickRanges() { const [y, m, d] = todayParts(), dow = (new Date().getDay() + 6) % 7; return [['Any date', null], ['Today', [dayStart(y, m, d), dayEnd(y, m, d)]], ['Yesterday', [dayStart(y, m, d - 1), dayEnd(y, m, d - 1)]], ['This week', [dayStart(y, m, d - dow), dayEnd(y, m, d)]], ['Last week', [dayStart(y, m, d - dow - 7), dayEnd(y, m, d - dow - 1)]], ['Last 7 days', [dayStart(y, m, d - 6), dayEnd(y, m, d)]], ['This month', [dayStart(y, m, 1), dayEnd(y, m, d)]]]; }
function showAuto(opt) {
  if (opt) autoOpt = { ...autoOpt, ...Object.fromEntries(Object.entries(opt).filter(([, v]) => v != null)) };
  const o = autoOpt, P = AUTO_TYPES[o.type], box = $('#autoBox'); $('#autoBg').classList.add('on');
  const have = Object.values(assets).filter(a => !a.missing && a.type !== 'audio' && a.file).length;
  const len = o.len || P.len, asp = o.aspect || S.aspect || '9:16';
  box.innerHTML = `<button class="small cx" id="auX" title="Close">✕</button>
    <h2>✦ Make a video</h2>
    <div class="hint">Pick a style and dates — PCAM finds the clips filmed then, picks the best moments and edits them for you. You can also just type it: <i>“bts recap from Dec 1 to Dec 7”</i>.</div>
    <h3>Style</h3><div class="auTypes">${Object.entries(AUTO_TYPES).map(([k, v]) => `<button class="small ${k === o.type ? 'on' : ''}" data-t="${k}">${v.emoji} ${v.label}</button>`).join('')}</div>
    <h3>Filmed between</h3>
    <div class="row auDates"><input type="date" id="auFrom" value="${dIn(o.range && o.range.from)}"><span>to</span><input type="date" id="auTo" value="${dIn(o.range && o.range.to)}"></div>
    <div class="auQuick">${quickRanges().map(([l], i) => `<button class="small" data-q="${i}">${l}</button>`).join('')}</div>
    <div class="row auOpts">
      <label>Length<select id="auLen">${[15, 20, 30, 45, 60, 90, 120, 180].map(s => `<option value="${s}" ${s === len ? 'selected' : ''}>${s < 60 ? s + ' sec' : s / 60 + ' min'}</option>`).join('')}${[15, 20, 30, 45, 60, 90, 120, 180].includes(len) ? '' : `<option value="${len}" selected>${len} sec</option>`}</select></label>
      <label>Shape<select id="auAsp">${Object.keys(ASPECTS).map(k => `<option ${k === asp ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    </div>
    <details ${o.title || autoSong ? 'open' : ''}><summary>Title and song (optional)</summary>
    <label>Title on screen<input id="auTitle" placeholder="${esc(P.title || 'none')}" value="${esc(o.title || '')}"></label>
    <div class="row" style="margin-top:8px"><button class="small" id="auSong">♪ ${autoSong ? esc(autoSong.name.slice(0, 28)) : 'Add a song'}</button>${autoSong ? '<button class="small" id="auSongX" title="No song">✕</button>' : ''}</div></details>
    <div class="auGo">
      <button class="acc" id="auRoll">📷 Choose from camera roll</button>
      ${isTouch ? '' : '<button id="auDir">📁 Choose a folder</button>'}
      ${have ? `<button id="auHave">Use my ${have} imported clip${have > 1 ? 's' : ''}</button>` : ''}
    </div>
    <div class="hint auTip">${isTouch ? 'iPhone: Photos opens — tap <b>Select</b> and slide your finger across that week (or pick an album). ' : 'Pick the clips or the folder they are in (e.g. your phone\'s DCIM folder or an SD card). '}PCAM checks the date each one was filmed and only uses the ones from your dates. Your clips stay on your device.</div>`;
  const keep = () => { autoOpt.len = +$('#auLen').value; autoOpt.aspect = $('#auAsp').value; autoOpt.title = $('#auTitle').value.trim() || null; const f = dOut($('#auFrom').value), t = dOut($('#auTo').value, true); autoOpt.range = f || t ? { from: f ?? dayStart(1990, 0, 1), to: t ?? dayEnd(...todayParts()), label: rangeLabel(f ?? t, t ?? dayEnd(...todayParts())) } : null; };
  box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { keep(); const lenWasDefault = autoOpt.len === AUTO_TYPES[autoOpt.type].len; autoOpt.type = b.dataset.t; if (lenWasDefault) autoOpt.len = null; showAuto(); });
  box.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const r = quickRanges()[+b.dataset.q][1]; $('#auFrom').value = r ? dIn(r[0]) : ''; $('#auTo').value = r ? dIn(r[1]) : ''; });
  box.querySelectorAll('input,select').forEach(i => i.addEventListener('keydown', e => e.stopPropagation()));
  $('#auX').onclick = closeAuto;
  $('#auSong').onclick = () => { keep(); $('#autoSongIn').click(); };
  if ($('#auSongX')) $('#auSongX').onclick = () => { keep(); autoSong = null; showAuto(); };
  $('#auRoll').onclick = () => { keep(); $('#autoFiles').value = ''; $('#autoFiles').click(); };
  if ($('#auDir')) $('#auDir').onclick = () => { keep(); pickFolder(); };
  if ($('#auHave')) $('#auHave').onclick = () => { keep(); closeAuto(); runAuto(Object.values(assets).filter(a => !a.missing && a.type !== 'audio' && a.file).map(a => ({ asset: a, file: a.file }))); };
}
const closeAuto = () => $('#autoBg').classList.remove('on');
$('#autoBg').addEventListener('pointerdown', e => { if (e.target.id === 'autoBg') closeAuto(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#autoBg').classList.contains('on')) { e.stopImmediatePropagation(); closeAuto(); } }, true);
$('#autoSongIn').onchange = e => { autoSong = e.target.files[0] || null; e.target.value = ''; showAuto(); };
$('#autoFiles').onchange = e => { const fs = [...e.target.files]; if (!fs.length) return; closeAuto(); runAuto(fs.map(file => ({ file }))); };
$('#autoDir').onchange = e => { const fs = [...e.target.files].filter(f => isMediaName(f.name)); if (!fs.length) return status('No videos or photos in that folder.'); closeAuto(); runAuto(fs.map(file => ({ file }))); };
async function pickFolder() {
  if (!window.showDirectoryPicker) { $('#autoDir').value = ''; return $('#autoDir').click(); }
  let dir; try { dir = await showDirectoryPicker({ id: 'pcam-roll', mode: 'read' }); } catch (e) { return; }
  closeAuto(); busy('Looking through the folder…');
  const files = [];
  async function walk(d, depth) {
    for await (const h of d.values()) {
      if (h.name.startsWith('.')) continue;
      if (h.kind === 'directory' && depth < 5) await walk(h, depth + 1);
      else if (h.kind === 'file' && isMediaName(h.name)) { try { files.push(await h.getFile()); } catch (e) { } }
      if (files.length > 5000) return;
    }
  }
  try { await walk(dir, 0); } catch (e) { console.warn(e); }
  busy(false);
  if (!files.length) return status('No videos or photos in that folder.');
  runAuto(files.map(file => ({ file })));
}

/* ---------------- choosing the moments ---------------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
// load a few of the chosen files into PCAM (not onto the timeline yet)
function importQuiet(f) {
  let a = Object.values(assets).find(x => x.name === f.name && x.size === f.size);
  if (a && !a.missing && a.el) return Promise.resolve(a);
  const type = (f.type || '').startsWith('image') || /\.(jpe?g|png|webp|hei[cf]|avif)$/i.test(f.name) ? 'image' : 'video';
  if (!a) { a = { id: uid(), name: f.name, size: f.size, type }; assets[a.id] = a; }
  a.missing = false; a.type = type; a.url = URL.createObjectURL(f); a.file = f;
  return new Promise(res => {
    const t0 = Date.now(), lim = type === 'image' ? 8000 : 30000;
    loadAssetEl(a, false);
    const iv = setInterval(() => { if (a.thumb && a.duration) { clearInterval(iv); res(a); } else if (Date.now() - t0 > lim) { clearInterval(iv); res(a.duration ? a : null); } }, 150);
  });
}
// how lively each part of a video is: compare frames a quarter second apart
async function scanMoments(a, points = 4) {
  const d = a.duration || 0; if (a.type !== 'video' || d < 1.2) return [{ t: 0, motion: .3, light: .5 }];
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = a.url;
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 18; const g = cv.getContext('2d', { willReadFrequently: true });
  const grab = t => new Promise(res => {
    let done = false; const fin = ok => { if (done) return; done = true; if (!ok) return res(null); try { g.drawImage(v, 0, 0, 32, 18); const px = g.getImageData(0, 0, 32, 18).data, out = new Float32Array(576); for (let i = 0; i < 576; i++) out[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 765; res(out); } catch (e) { res(null); } };
    v.addEventListener('seeked', () => fin(true), { once: true }); setTimeout(() => fin(false), 1500);
    try { v.currentTime = Math.min(t, d - .05); } catch (e) { fin(false); }
  });
  try {
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; setTimeout(res, 4000); });
    const out = [];
    for (let i = 0; i < points; i++) {
      const t = Math.max(.35, d * (i + .5) / points - .5);
      const f1 = await grab(t), f2 = await grab(t + .25);
      if (!f1 || !f2) continue;
      let diff = 0, light = 0; for (let k = 0; k < 576; k++) { diff += Math.abs(f1[k] - f2[k]); light += f1[k]; }
      out.push({ t, motion: diff / 576, light: light / 576 });
    }
    return out.length ? out : [{ t: Math.max(0, d / 2 - 1), motion: .2, light: .5 }];
  } catch (e) { return [{ t: Math.max(0, d / 2 - 1), motion: .2, light: .5 }]; }
  finally { v.removeAttribute('src'); v.load(); }
}
function momentScore(m, pick) {
  const dark = m.light < .12 ? .6 : m.light > .93 ? .3 : 0;
  const mo = pick === 'steady' ? .25 - Math.abs(m.motion - .03) * 4 : pick === 'even' ? .2 : Math.min(m.motion, .25);
  return mo - dark;
}

/* ---------------- build ---------------- */
let autoBusy = false;
async function runAuto(items) {
  if (autoBusy) return status('Still making the last video…');
  autoBusy = true;
  try { const r = await buildAuto(items); if (r) status(r); }
  catch (e) { console.error(e); status('Could not make the video: ' + e.message); }
  finally { autoBusy = false; busy(false); }
}
async function buildAuto(items, opts = {}) {
  const o = { ...autoOpt }, P = AUTO_TYPES[o.type] || AUTO_TYPES.highlight, L = o.len || P.len;
  // 1. when was each one filmed?
  busy(`Reading the dates of ${items.length} clip${items.length > 1 ? 's' : ''}…`);
  let i = 0;
  for (const it of items) { if (it.wall == null) { const d = it.asset && it.asset.taken ? { wall: it.asset.taken, src: it.asset.takenSrc } : await mediaDate(it.file); it.wall = d.wall; it.src = d.src; } if (++i % 20 === 0) busy(`Reading dates… ${i}/${items.length}`); }
  const known = items.filter(x => x.src === 'meta').length;
  let pool = items;
  if (o.range) {
    pool = items.filter(x => x.wall >= o.range.from && x.wall <= o.range.to);
    if (!pool.length) {
      busy(false);
      const ws = items.map(x => x.wall).sort((a, b) => a - b), span = ws.length ? rangeLabel(ws[0], ws[ws.length - 1]) : '';
      if (!known) { if (!confirm(`Your ${isTouch ? 'phone' : 'browser'} didn't share when these clips were filmed, so PCAM can't check them against ${o.range.label}.\n\nOK = use all ${items.length} you picked\nCancel = stop`)) return 'Stopped — pick just the clips from those days and try again.'; pool = items; }
      else if (!confirm(`None of the ${items.length} clips you picked were filmed ${o.range.label} (they're from ${span}).\n\nOK = use them anyway\nCancel = stop`)) return `No clips from ${o.range.label} — they were filmed ${span}.`;
      else pool = items;
    }
  }
  pool.sort((a, b) => a.wall - b.wall || natKey(a.file.name).localeCompare(natKey(b.file.name)));
  // 2. how many clips do we need? load about twice that, spread across the days
  const avg = (P.seg[0] + P.seg[1]) / 2, need = Math.max(3, Math.round(L / avg)), want = Math.min(pool.length, Math.max(need + 2, Math.ceil(need * 1.6)), 70);
  const chosen = spread(pool, want, opts.seed);
  const loaded = [];
  for (let k = 0; k < chosen.length; k++) {
    busy(`Opening clips… ${k + 1}/${chosen.length}`);
    const a = chosen[k].asset && chosen[k].asset.el ? chosen[k].asset : await importQuiet(chosen[k].file);
    if (a) { a.taken = chosen[k].wall; a.takenSrc = chosen[k].src; loaded.push({ ...chosen[k], asset: a }); }
  }
  if (!loaded.length) return 'Could not open any of those clips.';
  // 3. find the best moment in each
  for (let k = 0; k < loaded.length; k++) {
    busy(`Watching your clips for the best moments… ${k + 1}/${loaded.length}`);
    const x = loaded[k]; x.moments = x.asset._moments || (x.asset._moments = await scanMoments(x.asset));
    x.best = x.moments.reduce((p, q) => momentScore(q, P.pick) + (opts.seed ? Math.random() * .04 : 0) > momentScore(p, P.pick) ? q : p);
    x.score = momentScore(x.best, P.pick);
  }
  busy(false);
  // 4. keep the best clip from each stretch of time, in the order they were filmed
  const picked = bestPerBucket(loaded, need);
  return assemble(picked, o, P, L, { known, from: items.length, inRange: pool.length });
}
// evenly spaced over the timeline, so a week-long shoot shows every day
function spread(list, n, seed) {
  if (list.length <= n) return list.slice();
  const out = []; for (let i = 0; i < n; i++) { const j = Math.min(list.length - 1, Math.floor((i + (seed ? Math.random() * .8 + .1 : .5)) * list.length / n)); if (!out.includes(list[j])) out.push(list[j]); }
  return out;
}
function bestPerBucket(list, n) {
  if (list.length <= n) return list.slice();
  const out = []; for (let i = 0; i < n; i++) { const b = list.slice(Math.floor(i * list.length / n), Math.floor((i + 1) * list.length / n)); if (b.length) out.push(b.reduce((p, q) => q.score > p.score ? q : p)); }
  return out;
}
function assemble(picked, o, P, L, info) {
  if (S.clips.length && !info.remix && !confirm(`Replace what's on your timeline with the new ${P.label.toLowerCase()} video?\n\n(Undo brings your current edit back.)`)) return 'Kept your timeline as it was.';
  snap(true); stop();
  const asp = o.aspect || S.aspect; S.aspect = asp; $('#aspect').value = asp; resize();
  S.clips = []; S.texts = S.texts.filter(x => !x.autoEdit); S.audio = S.audio.filter(x => !x.autoEdit); S.markers = [];
  S.fx = { ...S.fx, grain: 0, vignette: 0, letterbox: 0, beatPulse: 0, ...(P.fx || {}) };
  if ((o.mods || []).includes('cine')) Object.assign(S.fx, { letterbox: .8, grain: .25, vignette: .3 });
  // share the length out: every clip gets its share, never more than it has
  // not much footage: let each piece run longer (up to about twice the style's usual) to get nearer the length asked for
  const segMax = P.seg[1] * (picked.length * P.seg[1] < L * .8 ? 2.2 : 1), per = Math.min(segMax, Math.max(P.seg[0], L / picked.length));
  const mods = o.mods || [];
  let t = 0, prevDay = null, dayN = 0;
  const day = w => Math.floor(w / 864e5);
  picked.forEach((x, k) => {
    const a = x.asset, c = newClip(a), photo = a.type === 'image';
    let len = per * (.85 + ((k * 37) % 10) / 33);                      // a little variety in the rhythm
    len = Math.min(len, Math.max(.6, L - t));
    if (photo) { a.duration = Math.max(a.duration || 3, len); c.in = 0; c.out = len; c.kenburns = !P.beat; }
    else { const s = clamp(x.best.t - len * .25, 0, Math.max(0, a.duration - len)); c.in = +s.toFixed(3); c.out = +Math.min(a.duration, s + len).toFixed(3); }
    c.look = mods.includes('mono') ? 'mono' : mods.includes('vhs') ? 'vhs' : P.look || 'none';
    if (P.lut || mods.includes('cine')) { c.lut = P.lut || 'Teal & orange'; c.lutMix = .6; }
    c.volume = autoSong ? (P.keepSound ? 1 : .15) : 1;
    const newDay = prevDay !== null && day(x.wall) !== prevDay;
    c.transition = k === 0 ? (P.outro ? 'fade' : 'cut') : newDay && P.dayTrans ? P.dayTrans : P.trans[k % P.trans.length];
    if (k === picked.length - 1 && P.outro) c.outro = P.outro;
    S.clips.push(c);
    const s0 = t, s1 = t + (c.out - c.in) / (c.speed || 1);
    // labels: the time it was filmed, or the day number
    if (info.known) {
      if (P.stamps === 'time') S.texts.push(autoText('VHS stamp', new Date(x.wall).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).toUpperCase(), s0, s1, { size: 54 }));
      if (P.stamps === 'day' && (prevDay === null || newDay)) { dayN += prevDay === null ? 1 : Math.max(1, day(x.wall) - prevDay); S.texts.push(autoText('Location tag', `DAY ${dayN}\n${new Date(x.wall).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase()}`, s0, Math.min(s0 + 2.2, s0 + Math.max(1.2, s1 - s0)), {})); }
    }
    prevDay = day(x.wall); t = s1;
  });
  // title over the first seconds
  const span = o.range ? (o.range.to - o.range.from) / 864e5 : 0;
  const base = o.type === 'recap' && o.range ? (span <= 1.01 ? 'day recap' : span <= 8 ? 'week recap' : span <= 32 ? 'month recap' : 'recap') : P.title;
  const title = o.title != null ? o.title : base && (o.range && ['bts', 'recap', 'travel'].includes(o.type) ? `${base} · ${o.range.label}` : base);
  if (title) S.texts.push(autoText(P.titleStyle, P.titleStyle === 'Title box' || P.titleStyle === 'Word pop' ? title.toUpperCase() : title, 0, Math.min(2.8, t), P.titleStyle === 'Serif headline' ? { y: .42, size: 110 } : P.titleStyle === 'Title box' ? { y: .14 } : { y: .5, anim: 'pop' }));
  const done = () => { sel = null; multi = []; renderAll(); save(); seek(0); };
  lastAuto = { opt: o, picked: picked.map(x => ({ asset: x.asset, file: x.asset.file, wall: x.wall, src: x.src })) };
  // a song: under the whole video, cut on its beat for the fast styles
  if (autoSong) {
    const f = autoSong;
    let sa = Object.values(assets).find(x => x.name === f.name && x.size === f.size && x.type === 'audio');
    const place = a2 => { const au = newAud(a2, 0); au.out = Math.min(a2.duration, t); au.fadeOut = Math.min(2, t / 4); au.autoEdit = true; au.duck = P.keepSound ? .7 : 0; au.volume = P.keepSound ? .35 : 1; S.audio.push(au); };
    if (sa && sa.duration) place(sa);
    else {
      sa = { id: uid(), name: f.name, size: f.size, type: 'audio', url: URL.createObjectURL(f), file: f, missing: false }; assets[sa.id] = sa;
      const iv = setInterval(() => { if (!sa.duration || !sa.thumb) return; clearInterval(iv); place(sa); done();
        if (P.beat) runBeats().then(() => { const r = cutToBeat(P.seg[1] < 1.2 ? 1 : 2); S.fx.beatPulse = .6; renderAll(); save(); status('Cut to the beat of your song. ' + r); }); }, 200);
      loadAssetEl(sa, false);
    }
  }
  done();
  const n = picked.length, secs = Math.round(t);
  const days = new Set(picked.map(x => Math.floor(x.wall / 864e5))).size;
  const short = secs < L * .75 ? ` You had enough footage for ${secs}s of the ${L}s asked for — pick more clips (or a longer date range) for a longer one.` : '';
  return `✦ Made a ${secs}s ${P.label.toLowerCase()} video from ${n} clip${n > 1 ? 's' : ''}${o.range && info.known ? ` filmed ${o.range.label}` : ''}${days > 1 && info.known ? ` (${days} days)` : ''}. Play it! Type “remix” for a different cut, “make it 30 seconds”, or Undo to go back.` + (!info.known && info.from > 1 ? ' (Your phone didn\'t share filming dates, so clips are in the order you picked them.)' : '') + short;
}
function autoText(preset, text, start, end, extra) {
  const p = TEXT_PRESETS[preset] || {};
  return { ...TEXT_DEFAULT, ...p, id: uid(), preset, text, start: +start.toFixed(3), end: +Math.max(start + .5, end).toFixed(3), autoEdit: true, ...extra };
}
async function remixAuto(changes = {}) {
  if (!lastAuto) return false;
  autoOpt = { ...lastAuto.opt, ...changes };
  const items = lastAuto.picked.concat();
  // add back the clips we didn't use last time so a remix can choose differently
  for (const a of Object.values(assets)) if (a.taken && a.file && !items.some(x => x.asset === a) && (!autoOpt.range || (a.taken >= autoOpt.range.from && a.taken <= autoOpt.range.to))) items.push({ asset: a, file: a.file, wall: a.taken, src: a.takenSrc });
  autoBusy = true;
  try {
    const P = AUTO_TYPES[autoOpt.type], L = autoOpt.len || P.len;
    for (const x of items) { x.moments = x.asset._moments || (x.asset._moments = await scanMoments(x.asset)); x.best = x.moments.reduce((p, q) => momentScore(q, P.pick) + Math.random() * .05 > momentScore(p, P.pick) ? q : p); x.score = momentScore(x.best, P.pick) + Math.random() * .05; }
    items.sort((a, b) => a.wall - b.wall);
    const need = Math.max(3, Math.round(L / ((P.seg[0] + P.seg[1]) / 2)));
    status(assemble(bestPerBucket(items, need), autoOpt, P, L, { known: items.some(x => x.src === 'meta'), from: items.length, remix: true }));
  } finally { autoBusy = false; busy(false); }
  return '';
}

/* ---------------- typed requests ---------------- */
const MAKE_RE = /\b(make|create|build|put together|generate|cut|edit|give me|i want)\b/;
const VIDEO_RE = /\b(video|vlog|recap|reel|montage|compilation|highlights?|tiktok|short|dump|film|movie|edit|story|slideshow)\b/;
CMDS.unshift(
  [/^(remix|shuffle|another (?:version|cut)|try (?:it )?again|re-?do (?:it|the video))$/, () => lastAuto ? (remixAuto(), 'Remixing…') : false],
  [/^make (?:it|the video|this) (shorter|longer|(\d+(?:\.\d+)?)\s*-?\s*(s|secs?|seconds?|m|mins?|minutes?)(?: long)?)$/, m => {
    if (!lastAuto) return false;
    const cur = lastAuto.opt.len || AUTO_TYPES[lastAuto.opt.type].len;
    const len = m[1] === 'shorter' ? Math.max(10, Math.round(cur * .66)) : m[1] === 'longer' ? Math.round(cur * 1.5) : Math.round(+m[2] * (/^m/.test(m[3]) ? 60 : 1));
    remixAuto({ len }); return `Re-cutting it to ${len}s…`;
  }],
  [/^make (?:it|this|the video) (?:a |an |into a )?(.+?)(?: video| edit| style)?$/, m => {
    if (!lastAuto) return false; const ty = (AUTO_WORDS.find(([, r]) => r.test(m[1])) || [null])[0]; if (!ty) return false;
    remixAuto({ type: ty, len: null, title: null }); return `Re-cutting it as ${AUTO_TYPES[ty].label.toLowerCase()}…`;
  }],
  [/.+/, (m, t, raw) => {
    const p = parseAuto(raw);
    const asks = (p.source === 'roll') || (MAKE_RE.test(t) && (p.type || (p.range && VIDEO_RE.test(t)) || (VIDEO_RE.test(t) && /camera roll|photos|clips from|footage from/.test(t))));
    if (!asks || (!p.type && !p.range && p.source !== 'roll')) return false;
    if (/^(?:make|turn) (?:it|this|the video|the clip|clips?) /.test(t) && !p.range && p.source !== 'roll') return false;   // “make it black and white” stays an effect
    autoOpt = { type: p.type || (p.range ? 'recap' : 'highlight'), range: p.range, len: p.len, aspect: p.aspect, title: p.title, mods: p.mods };
    if (p.source === 'imported') { const it = Object.values(assets).filter(a => !a.missing && a.type !== 'audio' && a.file).map(a => ({ asset: a, file: a.file })); if (it.length) { runAuto(it); return `Making a ${AUTO_TYPES[autoOpt.type].label.toLowerCase()} video from your imported clips…`; } }
    showAuto();
    const P = AUTO_TYPES[autoOpt.type];
    return `${P.emoji} ${P.label}${p.mods.length ? ' (' + p.mods.map(m => ({ cine: 'cinematic', mono: 'black & white', vhs: 'vintage' })[m]).join(', ') + ')' : ''}${p.range ? ', filmed ' + p.range.label : ''}${p.len ? `, ${p.len}s` : ''} — tap 📷 Choose from camera roll${isTouch ? '' : ' (or a folder)'} and PCAM does the rest.`;
  }],
);
