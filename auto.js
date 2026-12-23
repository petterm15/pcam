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
  const range = parseRange(t.replace(/\b(?:mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(?:day)?\s+(?:the\s+)?(?=\d{1,2}(?:st|nd|rd|th)\b)/g, 'the ').replace(/\b\d+(?:\.\d+)?\s*-?\s*(?:s|secs?|seconds?|m|mins?|minutes?)\b/g, ' '));
  const len = parseLength(t);
  const aspect = /youtube|landscape|horizontal|16:9|widescreen/.test(t) ? '16:9' : /square|1:1/.test(t) ? '1:1' : /4:5|instagram post|feed post/.test(t) ? '4:5' : /tiktok|reels?|shorts|vertical|9:16|story/.test(t) ? '9:16' : null;
  const am = raw.match(/["“']([^"“”']{1,50})["”']\s+album/i) || raw.match(/\balbum\s+(?:called|named)?\s*["“']([^"“”']{1,50})["”']/i) || raw.match(/\b(?:from|in|use|using|with|of)\s+(?:my|the)\s+([a-z0-9][\w '&-]{0,40}?)\s+album\b/i) || raw.match(/\balbum\s+(?:called|named)\s+([\w '&-]{1,40}?)(?=$|\s+(?:from|for|and|with|into|as)\b|[,.])/i);
  const album = am ? am[1].trim() : null;
  const rest = album ? raw.replace(am[0], ' ') : raw;
  const q = rest.match(/["“”']([^"“”']{2,60})["“”']/) || rest.match(/\b(?:called|titled|named)\s+(.{2,60})$/i);
  let title = q ? q[1].trim() : null;
  if (!title && type === 'event') { const e = EVENT_TITLES.find(([k]) => t.includes(k)); if (e) title = e[1]; }
  if (!title && type === 'routine') title = /night/.test(t) ? 'my night routine' : /grwm|get ready/.test(t) ? 'get ready with me' : null;
  const source = /camera ?roll|photo library|my photos|gallery|my phone|my videos|my footage|(?:search|look through|go through) my/.test(t) ? 'roll' : /imported|my clips|these clips|the clips i/.test(t) ? 'imported' : null;
  const mods = [/cinematic|film look|moody/.test(t) && type !== 'cinematic' && 'cine', /black and white|b ?& ?w|monochrome/.test(t) && 'mono', /vintage|vhs|retro|camcorder|old school/.test(t) && 'vhs'].filter(Boolean);
  const useScript = /\b(?:with|using|use|from|read(?:ing)?|follow(?:ing)?)\s+(?:my|the)\s+script\b|\bscript\b/.test(t);
  const voice = /voice ?over|ai voice|narrat|read (?:it )?out|read my script/.test(t);
  return { type, range, len, aspect, title, source: album ? source || 'roll' : source, mods, album, script: useScript || voice ? (S.script || '').trim() || null : null, voice };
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
      // filmed on a camera (iPhone/Android write make + model) or a screen recording (Apple keys but no camera)
      // iPhone camera clips are .MOV with make/model; screen recordings are .MP4 with Apple keys but no camera or location
      const kind = /com\.apple\.quicktime\.(?:make|model)|com\.android\.(?:manufacturer|model)|manufacturer/i.test(s) ? 'camera' : /\.mp4$/i.test(f.name) && /com\.apple\.quicktime\./.test(s) && !/location\.ISO6709|\+\d\d\.\d+[+-]\d{3}\.\d+/.test(s) ? 'screen' : null;
      // Apple / Android write the local date and time it was filmed, e.g. 2026-12-01T09:31:22+0000
      const iso = s.match(/(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/);
      if (iso && +iso[1] > 1995) return { wall: Date.UTC(+iso[1], iso[2] - 1, +iso[3], +iso[4], +iso[5], +iso[6]), src: 'meta', kind };
      const i = s.indexOf('mvhd');
      if (i > 0) {
        const dv = new DataView(buf, i + 4), v = dv.getUint8(0);
        const secs = v === 1 ? dv.getUint32(4) * 2 ** 32 + dv.getUint32(8) : dv.getUint32(4);
        const ms = (secs - 2082844800) * 1000;
        if (secs > 0 && ms > Date.UTC(1995, 0, 1) && ms < Date.now() + 864e5) return { wall: wallOf(ms), src: 'meta', kind };
      }
      return kind ? { wall: wallOf(f.lastModified || Date.now()), src: 'file', kind } : null;
    }
    pos += size;
  }
  return null;
}
async function mediaDate(f) {
  const shot = /screen ?shot|screenshot|screen recording|screenrecording|^RPReplay/i.test(f.name) || /\.png$/i.test(f.name) || f.type === 'image/png';
  if (shot) return { wall: wallOf(f.lastModified || Date.now()), src: 'file', kind: /\.(png|jpe?g|heic)$/i.test(f.name) || /^image/.test(f.type) ? 'screenshot' : 'screen' };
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
    ${albumHtml(o)}
    <h3>Script <span class="hint" style="text-transform:none;letter-spacing:0;font-weight:400">— optional, one line per caption</span></h3>
    <textarea id="auScript" rows="3" placeholder="e.g.&#10;Day one on set&#10;We shot until sunrise&#10;Wrap party">${esc(o.script ?? S.script ?? '')}</textarea>
    <div class="auChk"><label class="chk"><input type="checkbox" id="auShow" ${o.showScript !== false ? 'checked' : ''}> Show the lines on screen</label><label class="chk"><input type="checkbox" id="auVoice" ${o.voice ? 'checked' : ''}> 🔊 Read it out (AI voice)</label></div>
    <details ${o.title || autoSong ? 'open' : ''}><summary>Title and song (optional)</summary>
    <label>Title on screen<input id="auTitle" placeholder="${esc(P.title || 'none')}" value="${esc(o.title || '')}"></label>
    <div class="row" style="margin-top:8px"><button class="small" id="auSong">♪ ${autoSong ? esc(autoSong.name.slice(0, 28)) : 'Add a song'}</button>${autoSong ? '<button class="small" id="auSongX" title="No song">✕</button>' : ''}</div></details>
    <div class="auGo">
      ${folderPending ? `<button class="acc" id="auPend">✦ Make it from ${pendingItems().length} clips</button>` : ''}
      <button class="${folderPending ? '' : 'acc'}" id="auRoll">📷 Choose from camera roll${isTouch ? ' or an album' : ''}</button>
      ${isTouch ? '' : `<button id="auDir">📁 ${rollHandle ? 'Choose a different folder' : 'Choose a folder (your albums)'}</button>`}
      ${have ? `<button id="auHave">Use my ${have} imported clip${have > 1 ? 's' : ''}</button>` : ''}
    </div>
    <div class="hint auTip">${isTouch ? `iPhone: Photos opens — tap Select and slide your finger across that week. <b>A whole album:</b> tap <b>Albums</b> → ${o.albumAsk ? '“' + esc(o.albumAsk) + '”' : 'your album'} → <b>Select</b> → slide across them all. Pick as many as you like — PCAM mines the best ones. ` : 'Pick the clips, or the folder your albums are in (each sub-folder is an album — e.g. a Photos export, your phone\'s DCIM folder or an SD card). PCAM remembers it. '}PCAM checks the date each one was filmed and only uses the ones from your dates. Your clips stay on your device.</div>`;
  const keep = () => { autoOpt.script = $('#auScript').value.trim() || null; autoOpt.showScript = $('#auShow').checked; autoOpt.voice = $('#auVoice').checked; autoOpt.len = +$('#auLen').value; autoOpt.aspect = $('#auAsp').value; autoOpt.title = $('#auTitle').value.trim() || null; const f = dOut($('#auFrom').value), t = dOut($('#auTo').value, true); autoOpt.range = f || t ? { from: f ?? dayStart(1990, 0, 1), to: t ?? dayEnd(...todayParts()), label: rangeLabel(f ?? t, t ?? dayEnd(...todayParts())) } : null; };
  box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { keep(); const lenWasDefault = autoOpt.len === AUTO_TYPES[autoOpt.type].len; autoOpt.type = b.dataset.t; if (lenWasDefault) autoOpt.len = null; showAuto(); });
  box.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const r = quickRanges()[+b.dataset.q][1]; $('#auFrom').value = r ? dIn(r[0]) : ''; $('#auTo').value = r ? dIn(r[1]) : ''; });
  box.querySelectorAll('input,select,textarea').forEach(i => i.addEventListener('keydown', e => e.stopPropagation()));
  box.querySelectorAll('[data-al]').forEach(b => b.onclick = () => { keep(); const n = b.dataset.al, cur = new Set(autoOpt.albums || []); if (n === '*') cur.clear(); else cur.has(n) ? cur.delete(n) : cur.add(n); autoOpt.albums = cur.size ? [...cur] : null; showAuto(); });
  if ($('#auPend')) $('#auPend').onclick = () => { keep(); const it = pendingItems(); folderPending = null; closeAuto(); runAuto(it); };
  if ($('#auAlbums')) $('#auAlbums').onclick = async () => { keep(); if (await rollPermission(true)) { await listAlbums(); showAuto(); } };
  if ($('#auUseAlbums')) $('#auUseAlbums').onclick = async () => { keep(); if (!(await rollPermission(true))) return; closeAuto(); busy('Looking through your albums…'); const it = await walkFolder(rollHandle, autoOpt.albums); busy(false); if (!it.length) return status('No videos or photos in those albums.'); runAuto(it); };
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
$('#autoDir').onchange = e => {
  const fs = [...e.target.files].filter(f => isMediaName(f.name)); if (!fs.length) return status('No videos or photos in that folder.');
  gotFolder(fs.map(file => { const parts = (file.webkitRelativePath || '').split('/'); return { file, album: parts.length > 2 ? parts[1] : '' }; }), (fs[0].webkitRelativePath || '').split('/')[0]);
};
/* albums = the sub-folders of your photos folder; on a computer PCAM remembers that folder */
let rollHandle = null, rollAlbums = null, folderPending = null;
const kvDb = () => new Promise((res, rej) => { const r = indexedDB.open('pcam-auto', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const kv = (mode, fn) => kvDb().then(d => new Promise((res, rej) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
if (window.showDirectoryPicker) kv('readonly', st => st.get('roll')).then(h => { if (h) rollHandle = h; }).catch(() => { });
async function rollPermission(ask) {
  if (!rollHandle) return false;
  try { if ((await rollHandle.queryPermission({ mode: 'read' })) === 'granted') return true; return ask && (await rollHandle.requestPermission({ mode: 'read' })) === 'granted'; } catch (e) { return false; }
}
async function listAlbums() {
  rollAlbums = [];
  try { for await (const h of rollHandle.values()) if (h.kind === 'directory' && !h.name.startsWith('.')) rollAlbums.push(h.name); } catch (e) { console.warn(e); }
  rollAlbums.sort((a, b) => natKey(a).localeCompare(natKey(b)));
  return rollAlbums;
}
async function walkFolder(dir, only) {
  const out = [];
  async function walk(d, depth, album) {
    for await (const h of d.values()) {
      if (h.name.startsWith('.')) continue;
      if (h.kind === 'directory') { if (depth === 0 && only && only.length && !only.includes(h.name)) continue; if (depth < 5) await walk(h, depth + 1, depth === 0 ? h.name : album); }
      else if (isMediaName(h.name) && (!only || !only.length || depth > 0)) { try { out.push({ file: await h.getFile(), album }); } catch (e) { } }
      if (out.length > 5000) return;
    }
  }
  try { await walk(dir, 0, ''); } catch (e) { console.warn(e); }
  return out;
}
const albumMatch = (name, list) => { const n = name.toLowerCase().trim(); return list.find(a => a.toLowerCase() === n) || list.find(a => a.toLowerCase().includes(n)) || list.find(a => n.includes(a.toLowerCase())); };
async function openAlbumByName(name) {
  if (!(await rollPermission(false))) { autoOpt.albums = null; showAuto(); status(`Tap “Show albums” to let PCAM open your photos folder, then pick “${name}”.`); return; }
  const list = await listAlbums(), hit = albumMatch(name, list);
  if (!hit) { autoOpt.albums = null; showAuto(); status(`No album called “${name}” in ${rollHandle.name} — your albums: ${list.slice(0, 12).join(', ') || 'none'}.`); return; }
  autoOpt.albums = [hit]; busy(`Opening “${hit}”…`);
  const it = await walkFolder(rollHandle, [hit]); busy(false);
  if (!it.length) return status(`“${hit}” has no videos or photos.`);
  runAuto(it);
}
function gotFolder(items, rootName) {
  const albums = new Set(items.map(x => x.album).filter(Boolean));
  if (autoOpt.albumAsk && albums.size) { const hit = albumMatch(autoOpt.albumAsk, [...albums]); if (hit) { autoOpt.albums = [hit]; closeAuto(); return runAuto(items.filter(x => x.album === hit)); } }
  if (albums.size > 1) { folderPending = { items, root: rootName }; autoOpt.albums = null; showAuto(); status(`${albums.size} albums in “${rootName}” — pick the ones to use (or all), then ✦ Make it.`); return; }
  closeAuto(); runAuto(items);
}
const pendingItems = () => { const f = folderPending; if (!f) return []; const al = autoOpt.albums; return al && al.length ? f.items.filter(x => al.includes(x.album)) : f.items; };
function albumHtml(o) {
  const chips = (names, counts) => `<div class="auTypes auAlb"><button class="small ${!(o.albums && o.albums.length) ? 'on' : ''}" data-al="*">All</button>${names.map(n => `<button class="small ${o.albums && o.albums.includes(n) ? 'on' : ''}" data-al="${esc(n)}">${esc(n)}${counts ? ` <span class="hint">${counts.get(n)}</span>` : ''}</button>`).join('')}</div>`;
  if (folderPending) {
    const cnt = new Map(); folderPending.items.forEach(x => cnt.set(x.album || '(loose files)', (cnt.get(x.album || '(loose files)') || 0) + 1));
    return `<h3>Albums in “${esc(folderPending.root || 'your folder')}”</h3>${chips([...cnt.keys()].filter(n => n !== '(loose files)'), cnt)}`;
  }
  if (isTouch || !rollHandle) return '';
  if (!rollAlbums) return `<h3>Your albums</h3><button class="small" id="auAlbums">📁 Show albums in “${esc(rollHandle.name)}”</button>`;
  return `<h3>Your albums <span class="hint" style="text-transform:none;letter-spacing:0;font-weight:400">— in “${esc(rollHandle.name)}”</span></h3>${chips(rollAlbums)}<div class="auGo" style="margin-top:8px"><button class="acc" id="auUseAlbums">✦ Make it from ${o.albums && o.albums.length ? o.albums.length === 1 ? '“' + esc(o.albums[0]) + '”' : o.albums.length + ' albums' : 'all albums'}</button></div>`;
}
async function pickFolder() {
  if (!window.showDirectoryPicker) { $('#autoDir').value = ''; return $('#autoDir').click(); }
  let dir; try { dir = await showDirectoryPicker({ id: 'pcam-roll', mode: 'read' }); } catch (e) { return; }
  rollHandle = dir; rollAlbums = null; kv('readwrite', st => st.put(dir, 'roll')).catch(() => { });
  busy('Looking through the folder…'); const items = await walkFolder(dir); busy(false);
  if (!items.length) return status('No videos or photos in that folder.');
  gotFolder(items, dir.name);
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
// look at a clip quickly: how lively, how bright and how sharp each part is (frames a quarter second apart)
const GW = 48, GH = 27, GN = GW * GH;
function grayOf(g, src, w, h) { g.drawImage(src, 0, 0, w || GW, h || GH); const px = g.getImageData(0, 0, GW, GH).data, out = new Float32Array(GN); for (let i = 0; i < GN; i++) out[i] = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 765; return out; }
function frameStats(f) {
  let light = 0, sharp = 0;
  for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) { const i = y * GW + x; sharp += Math.abs(4 * f[i] - f[i - 1] - f[i + 1] - f[i - GW] - f[i + GW]); }
  for (let i = 0; i < GN; i++) light += f[i];
  return { light: light / GN, sharp: sharp / ((GW - 2) * (GH - 2)) };
}
const sigOf = f => { const o = new Float32Array(32); for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) o[Math.min(3, y * 4 / GH | 0) * 8 + Math.min(7, x * 8 / GW | 0)] += f[y * GW + x] / (GN / 32); return o; };
const sigDist = (a, b) => { if (!a || !b) return 1; let d = 0; for (let i = 0; i < 32; i++) d += Math.abs(a[i] - b[i]); return d / 32; };
async function scanURL(url, points = 4, dur) {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  const cv = document.createElement('canvas'); cv.width = GW; cv.height = GH; const g = cv.getContext('2d', { willReadFrequently: true });
  let d = dur || 0;
  const grab = t => new Promise(res => {
    let done = false; const fin = ok => { if (done) return; done = true; if (!ok) return res(null); try { res(grayOf(g, v)); } catch (e) { res(null); } };
    v.addEventListener('seeked', () => fin(true), { once: true }); setTimeout(() => fin(false), 1500);
    try { v.currentTime = Math.max(0, Math.min(t, d - .05)); } catch (e) { fin(false); }
  });
  const flat = t => ({ dur: d, sig: null, moments: [{ t, motion: .15, light: .5, sharp: .05 }] });
  try {
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('cannot read')); setTimeout(res, 5000); });
    if (!d) d = isFinite(v.duration) ? v.duration : 0;
    if (!d || !v.videoWidth) return flat(0);
    if (d < 1.2) { const f = await grab(d / 2); return f ? { dur: d, sig: sigOf(f), moments: [{ t: 0, motion: .1, ...frameStats(f) }] } : flat(0); }
    const out = []; let sig = null;
    for (let i = 0; i < points; i++) {
      const t = Math.max(.35, d * (i + .5) / points - .5);
      const f1 = await grab(t), f2 = await grab(t + .25);
      if (!f1 || !f2) continue;
      if (!sig) sig = sigOf(f1);
      let diff = 0; for (let k = 0; k < GN; k++) diff += Math.abs(f1[k] - f2[k]);
      out.push({ t, motion: diff / GN, ...frameStats(f1) });
    }
    return out.length ? { dur: d, sig, moments: out } : flat(Math.max(0, d / 2 - 1));
  } catch (e) { return flat(Math.max(0, d / 2 - 1)); }
  finally { v.removeAttribute('src'); v.load(); }
}
async function scanImage(file) {
  try {
    const bm = await createImageBitmap(file, { resizeWidth: GW, resizeHeight: GH });
    const cv = document.createElement('canvas'); cv.width = GW; cv.height = GH; const g = cv.getContext('2d', { willReadFrequently: true });
    const f = grayOf(g, bm); bm.close && bm.close();
    return { dur: 3, sig: sigOf(f), moments: [{ t: 0, motion: .12, ...frameStats(f) }] };
  } catch (e) { return { dur: 3, sig: null, moments: [{ t: 0, motion: .12, light: .5, sharp: .05 }] }; }
}
const isImgFile = f => (f.type || '').startsWith('image') || /\.(jpe?g|png|webp|hei[cf]|avif)$/i.test(f.name);
const scanCache = new Map();   // name|size|date → scan, so a remix doesn't look again
async function quickScan(it, points) {
  const k = it.file.name + '|' + it.file.size + '|' + it.file.lastModified;
  if (scanCache.has(k)) return scanCache.get(k);
  let r;
  if (isImgFile(it.file)) r = await scanImage(it.file);
  else { const u = URL.createObjectURL(it.file); try { r = await scanURL(u, points); } finally { URL.revokeObjectURL(u); } }
  scanCache.set(k, r); return r;
}
async function scanMoments(a, points = 4) {
  if (a.type !== 'video') return [{ t: 0, motion: .12, light: .5, sharp: .05 }];
  return (await scanURL(a.url, points, a.duration)).moments;
}
function momentScore(m, pick, sharpMax = .12) {
  const dark = m.light < .12 ? .6 : m.light < .2 ? .2 : m.light > .93 ? .3 : 0;
  const mo = pick === 'steady' ? .25 - Math.abs(m.motion - .03) * 4 : pick === 'even' ? .2 : Math.min(m.motion, .25);
  const sh = m.sharp != null ? Math.min(1, m.sharp / sharpMax) * .2 : .1;   // blurry shots score lower
  return mo + sh - dark;
}
// what's in the shot (iPhone app: Apple's on-device Vision labels) → does it suit this kind of video?
const SHOT_LIKES = {
  bts: /people|adult|crowd|camera|camcorder|tripod|light|lamp|spotlight|stage|studio|film|cinema|theater|microphone|headphones|equipment|cable|costume|makeup|monitor|screen|director|crew|clapper|set/,
  dayinlife: /people|adult|food|drink|coffee|street|car|interior|home|kitchen|desk|computer|sky|outdoor|dog|cat|plant|shop|cafe/,
  travel: /landmark|beach|mountain|sky|ocean|sea|lake|water|street|city|cityscape|architecture|building|airplane|airport|train|nature|sunset|sunrise|landscape|boat|hiking|bridge|monument|temple|castle|harbor|forest|desert|snow/,
  recap: /people|adult|crowd|food|sky|outdoor|street|city|stage|party|celebration/,
  highlight: /people|crowd|sport|stage|concert|party|celebration|sky|sunset|car|dancing|skateboard|surfing|beach/,
  cinematic: /sky|sunset|sunrise|landscape|city|cityscape|street|nature|ocean|sea|light|night|fog|mountain|architecture|rain/,
  vlog: /people|adult|face|street|food|drink|car|interior|city|cafe/,
  routine: /bathroom|bedroom|kitchen|coffee|food|cosmetic|makeup|mirror|bed|clothing|shoe|interior|breakfast|tea|skincare/,
  photodump: /people|adult|food|drink|sky|outdoor|sunset|beach|city|street|party|dog|cat|flower|nature/,
  event: /crowd|people|party|celebration|cake|birthday|concert|stage|wedding|balloon|dancing|festival|fireworks|candle|decoration|light/,
  gym: /gym|exercise|weight|dumbbell|barbell|fitness|sport|athlete|treadmill|yoga|bicycle|running|kettlebell|boxing/,
};
const SHOT_JUNK = /document|text|receipt|paper|printed|handwriting|whiteboard|menu|screenshot|qr|barcode|chart|diagram|ceiling|floor|carpet|keyboard|label|sign|envelope|invoice|ticket/;
const FACE_TYPES = /vlog|dayinlife|event|bts|routine|photodump/;
function contentScore(scan, type) {
  if (!scan || !scan.labels) return { score: 0 };
  const likes = SHOT_LIKES[type] || SHOT_LIKES.recap; let like = 0, junk = 0; const hits = [];
  for (const [name, c] of scan.labels) { const n = name.toLowerCase().replace(/_/g, ' '); if (likes.test(n)) { like += c; if (c > .25) hits.push(n); } else if (SHOT_JUNK.test(n)) junk += c; }
  let score = Math.min(1, like) * .35 - Math.min(1, junk) * .5 + (scan.faces && FACE_TYPES.test(type) ? .08 : 0) + (scan.aesthetic != null ? scan.aesthetic * .1 : 0);
  const unfit = scan.utility === true || (junk >= .5 && like < .2);
  if (unfit) score -= .5;
  return { score, unfit, hits };
}
// out of many clips: the best ones, no near-duplicates, spread across the days
function mineBest(cands, want, pick, type) {
  const sharpMax = Math.max(.02, ...cands.flatMap(x => x.scan.moments.map(m => m.sharp || 0))) * .8;
  for (const x of cands) {
    x.best = x.scan.moments.reduce((p, q) => momentScore(q, pick, sharpMax) > momentScore(p, pick, sharpMax) ? q : p);
    x.fit = contentScore(x.scan, type);
    x.score = momentScore(x.best, pick, sharpMax) - (x.scan.dur && x.scan.dur < 1 ? .3 : 0) + x.fit.score;
  }
  const days = new Map(); cands.forEach(x => days.set(Math.floor(x.wall / 864e5), 0));
  const cap = days.size > 1 ? Math.ceil(want / days.size) + 1 : Infinity, out = [];
  const dup = x => out.some(y => sigDist(x.scan.sig, y.scan.sig) < .035 && Math.abs(x.wall - y.wall) < 9e5);
  mineBest.dups = 0;
  const ranked = cands.slice().sort((a, b) => b.score - a.score);
  for (const pass of [0, 1]) for (const x of ranked) {
    if (out.length >= want) break;
    if (out.includes(x)) continue;
    if (dup(x)) { if (pass === 0) mineBest.dups++; continue; }
    const dk = Math.floor(x.wall / 864e5);
    if (pass === 0 && days.get(dk) >= cap) continue;
    out.push(x); days.set(dk, days.get(dk) + 1);
  }
  return out.sort((a, b) => a.wall - b.wall);
}
let autoStop = false;
function busyStop(on) {
  let b = $('#auStop');
  if (!on) { if (b) b.remove(); return; }
  if (!b) { $('#busy').insertAdjacentHTML('beforeend', '<button id="auStop" class="small" style="margin-left:12px">Use the best so far</button>'); b = $('#auStop'); b.onclick = () => { autoStop = true; b.textContent = 'Finishing…'; }; }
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
  const o = { ...autoOpt }, P = AUTO_TYPES[o.type] || AUTO_TYPES.highlight;
  let L = o.len || P.len;
  if (o.script && o.voice) L = Math.max(L, Math.ceil(voiceSecs(o.script)) + 2);    // long enough for the voiceover
  // 1. when was each one filmed?
  busy(`Reading the dates of ${items.length} clip${items.length > 1 ? 's' : ''}…`);
  let i = 0;
  for (const it of items) { if (it.wall == null) { const d = it.asset && it.asset.taken ? { wall: it.asset.taken, src: it.asset.takenSrc } : await mediaDate(it.file); it.wall = d.wall; it.src = d.src; it.kind = d.kind; } if (++i % 20 === 0) busy(`Reading dates… ${i}/${items.length}`); }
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
  // not filmed on a camera: screenshots and screen recordings don't belong in a recap
  const skip = { screenshot: 0, screen: 0, dark: 0, tiny: 0, dup: 0, junk: 0 };
  { const keep = pool.filter(x => { if (x.asset || (x.kind !== 'screenshot' && x.kind !== 'screen')) return true; skip[x.kind]++; return false; }); if (keep.length) pool = keep; else skip.screenshot = skip.screen = 0; }
  if (o.albums && o.albums.length && pool.some(x => x.album != null)) { const inA = pool.filter(x => o.albums.includes(x.album)); if (inA.length) pool = inA; }
  pool.sort((a, b) => a.wall - b.wall || natKey(a.file.name).localeCompare(natKey(b.file.name)));
  // 2. how many clips do we need?
  const avg = (P.seg[0] + P.seg[1]) / 2, need = Math.max(3, Math.round(L / avg)), want = Math.min(pool.length, Math.max(need + 2, Math.ceil(need * 1.4)), 70);
  // 3. lots of clips (a whole album): look at each one quickly and keep the best — sharp, bright enough, lively, no repeats
  let chosen = pool;
  if (pool.length > want) {
    const cands = spread(pool, Math.min(pool.length, 240), opts.seed), pts = cands.length > 120 ? 2 : 3;
    autoStop = false; busyStop(true);
    const seen = [];
    for (let k = 0; k < cands.length && !autoStop; k++) {
      busy(`Finding your best clips… ${k + 1}/${cands.length}`); busyStop(true);
      cands[k].scan = await quickScan(cands[k], pts); seen.push(cands[k]);
    }
    busyStop(false);
    const usable = seen.filter(x => { if (contentScore(x.scan, o.type).unfit) { skip.junk++; return false; } const m = x.scan.moments; if (m.length && m.every(q => q.light < .07)) { skip.dark++; return false; } if (x.scan.dur && x.scan.dur < .8 && !isImgFile(x.file)) { skip.tiny++; return false; } return true; });
    if (usable.length >= Math.min(want, 3)) seen.splice(0, seen.length, ...usable); else skip.dark = skip.tiny = skip.junk = 0;
    chosen = mineBest(seen.length >= want ? seen : seen.concat(cands.filter(x => !seen.includes(x)).slice(0, want - seen.length).map(x => ({ ...x, scan: { dur: 0, sig: null, moments: [{ t: 1, motion: .1, light: .5 }] } }))), want, P.pick, o.type);
  }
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
    const x = loaded[k]; x.moments = x.asset._moments || (x.asset._moments = x.scan && x.scan.moments.length > 1 && x.asset.type === 'video' ? x.scan.moments : await scanMoments(x.asset));
    x.best = x.moments.reduce((p, q) => momentScore(q, P.pick) + (opts.seed ? Math.random() * .04 : 0) > momentScore(p, P.pick) ? q : p);
    x.score = momentScore(x.best, P.pick);
  }
  busy(false);
  // pocket / lens-covered clips (black all the way through) don't belong, if there's enough else
  const darkOnes = loaded.filter(x => x.moments.length && x.moments.every(q => q.light < .07));
  if (darkOnes.length && loaded.length - darkOnes.length >= 3) { darkOnes.forEach(x => loaded.splice(loaded.indexOf(x), 1)); if (typeof skip !== 'undefined') skip.dark += darkOnes.length; }
  // 4. keep the best clip from each stretch of time, in the order they were filmed
  const picked = bestPerBucket(loaded, need);
  skip.dup = mineBest.dups || 0; mineBest.dups = 0;
  return assemble(picked, o, P, L, { known, from: items.length, inRange: pool.length, skip, checked: chosen.length < pool.length ? Math.min(pool.length, 240) : 0 });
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
  if (o.script) {
    S.script = o.script; const si = $('#scriptIn'); if (si) { si.value = o.script; if (typeof updateScriptStats === 'function') updateScriptStats(); }
    if (o.showScript !== false) { scriptToText(); renderAll(); save(); }
    if (o.voice && !info.remix) { S.clips.forEach(c => c.volume = Math.min(c.volume, .25)); seek(0); setTimeout(() => speakScript(), 50); }
  }
  const n = picked.length, secs = Math.round(t);
  const days = new Set(picked.map(x => Math.floor(x.wall / 864e5))).size;
  const short = secs < L * .75 ? ` You had enough footage for ${secs}s of the ${L}s asked for — pick more clips (or a longer date range) for a longer one.` : '';
  const sk = info.skip || {}, skips = [sk.screenshot && `${sk.screenshot} screenshot${sk.screenshot > 1 ? 's' : ''}`, sk.screen && `${sk.screen} screen recording${sk.screen > 1 ? 's' : ''}`, sk.dark && `${sk.dark} dark/pocket clip${sk.dark > 1 ? 's' : ''}`, sk.tiny && `${sk.tiny} too-short clip${sk.tiny > 1 ? 's' : ''}`, sk.dup && `${sk.dup} near-duplicate${sk.dup > 1 ? 's' : ''}`, sk.junk && `${sk.junk} off-topic shot${sk.junk > 1 ? 's' : ''} (documents, receipts…)`].filter(Boolean);
  const how = info.from > n ? ` Checked ${info.from} clip${info.from > 1 ? 's' : ''}${o.range && info.known && info.inRange < info.from ? ` — ${info.inRange} from your dates` : ''}${skips.length ? `; skipped ${skips.join(', ')}` : ''}; used the best ${n}.` : '';
  const seen2 = {}; picked.forEach(x => (x.fit && x.fit.hits || []).forEach(h => seen2[h] = (seen2[h] || 0) + 1));
  const shows = Object.entries(seen2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([h]) => h);
  const showTxt = shows.length ? ` Picked shots with ${shows.join(', ')}.` : '';
  return `✦ Made a ${secs}s ${P.label.toLowerCase()} video from ${n} clip${n > 1 ? 's' : ''}${o.range && info.known ? ` filmed ${o.range.label}` : ''}${days > 1 && info.known ? ` (${days} days)` : ''}. Play it! Type “remix” for a different cut, “make it 30 seconds”, or Undo to go back.${how}${showTxt}` + (!info.known && info.from > 1 ? ' (Your phone didn\'t share filming dates, so clips are in the order you picked them.)' : '') + short;
}
const voiceSecs = sc => sc.split('\n').map(x => x.trim()).filter(Boolean).reduce((n, l) => n + l.split(/\s+/).length / 2.6 + .25, 0);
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
    if (!asks || (!p.type && !p.range && p.source !== 'roll' && !p.album)) return false;
    if (/^(?:make|turn) (?:it|this|the video|the clip|clips?) /.test(t) && !p.range && p.source !== 'roll') return false;   // “make it black and white” stays an effect
    autoOpt = { ...autoOpt, type: p.type || (p.range ? 'recap' : 'highlight'), range: p.range, len: p.len, aspect: p.aspect, title: p.title, mods: p.mods, albums: p.album ? [p.album] : null, albumAsk: p.album, script: p.script ?? autoOpt.script ?? null, voice: p.voice, showScript: true };
    if (window.nativeRoll && (p.source === 'roll' || p.album)) { autoOpt.nAlbum = null; nativeRoll(); const P0 = AUTO_TYPES[autoOpt.type]; return `${P0.emoji} Searching your camera roll${p.album ? ` (“${p.album}” album)` : ''}${p.range ? ' for clips filmed ' + p.range.label : ''}…`; }
    if (p.album && !isTouch && rollHandle) { openAlbumByName(p.album); return `Looking for your “${p.album}” album…`; }
    if (p.source === 'imported') { const it = Object.values(assets).filter(a => !a.missing && a.type !== 'audio' && a.file).map(a => ({ asset: a, file: a.file })); if (it.length) { runAuto(it); return `Making a ${AUTO_TYPES[autoOpt.type].label.toLowerCase()} video from your imported clips…`; } }
    showAuto();
    const P = AUTO_TYPES[autoOpt.type];
    if (isTouch && p.source === 'roll' && !p.album) {
      $('#autoFiles').value = ''; $('#autoFiles').click();
      return `${P.emoji} ${P.label}${p.range ? ', filmed ' + p.range.label : ''} — Photos is open: ${p.range ? 'scroll to ' + fmtDay(p.range.from) + ', ' : ''}tap Select and slide your finger across ${p.range ? 'to ' + fmtDay(p.range.to) : 'the clips'}. Grab extra if it's easier — PCAM drops anything outside your dates and anything that doesn't belong (screenshots, screen recordings, pocket clips, repeats), then picks the best.`;
    }
    if (p.album) return `${P.emoji} ${P.label} from your “${p.album}” album — ${isTouch ? 'tap 📷, then Albums → ' + p.album + ' → Select and slide across them all.' : 'tap 📁 and choose the folder with your albums.'}`;
    return `${P.emoji} ${P.label}${p.mods.length ? ' (' + p.mods.map(m => ({ cine: 'cinematic', mono: 'black & white', vhs: 'vintage' })[m]).join(', ') + ')' : ''}${p.range ? ', filmed ' + p.range.label : ''}${p.len ? `, ${p.len}s` : ''} — tap 📷 Choose from camera roll${isTouch ? '' : ' (or a folder)'} and PCAM does the rest.`;
  }],
);
