/* PCAM inside the iPhone app: native Photos access. On the website this file does nothing. */
'use strict';
const isNativeApp = !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
const PcamPhotos = isNativeApp ? (Capacitor.Plugins && Capacitor.Plugins.PcamPhotos) || (Capacitor.registerPlugin && Capacitor.registerPlugin('PcamPhotos')) : null;
if (isNativeApp) {
  document.documentElement.classList.add('native');
  // Google blocks its sign-in page inside apps; until native sign-in lands, sync from the website
  cloudSignIn = async function () { status('Google Drive sign-in is coming to the iPhone app in the next update — for now sync from petterm15.github.io/pcam in Safari.'); };
  let photoAccess = null;
  const libLine = async () => {
    const box = $('#autoBox'), at = box && box.querySelector('.auQuick'); if (!at || !PcamPhotos) return;
    let el = $('#auLib'); if (!el) { at.insertAdjacentHTML('afterend', '<div id="auLib" class="hint" style="margin:6px 0"></div>'); el = $('#auLib'); }
    try {
      if (!photoAccess || photoAccess === 'ask') photoAccess = (await PcamPhotos.access({ ask: true })).status;
      if (photoAccess === 'denied' || photoAccess === 'restricted') { el.innerHTML = '📱 PCAM can\'t see your Photos. <button class="small" id="auSet">Open Settings</button> → Photos → Full Access.'; $('#auSet').onclick = () => PcamPhotos.openSettings(); return; }
      const f = dOut($('#auFrom').value), t = dOut($('#auTo').value, true);
      if (f == null && t == null) { el.textContent = '📱 Pick dates and PCAM counts what\'s in your whole library from then.'; return; }
      const r = await PcamPhotos.count({ from: f ?? dayStart(1990, 0, 1), to: t ?? dayEnd(...todayParts()) });
      el.textContent = `📱 Your library has ${r.videos} video${r.videos === 1 ? '' : 's'} and ${r.photos - r.screenshots} photo${r.photos - r.screenshots === 1 ? '' : 's'} from these dates${r.screenshots ? ` (+${r.screenshots} screenshot${r.screenshots === 1 ? '' : 's'}, skipped)` : ''}${photoAccess === 'limited' ? ' — only the ones you shared with PCAM' : ''}. Tap 📱 Search my camera roll and PCAM picks the best.`;
    } catch (e) { console.warn(e); el.textContent = ''; }
  };
  const _showAuto = showAuto;
  showAuto = function () { const r = _showAuto.apply(this, arguments); libLine(); ['#auFrom', '#auTo'].forEach(s => $(s) && $(s).addEventListener('change', libLine)); $('#autoBox').querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => setTimeout(libLine, 0))); return r; };
}

/* ---------- step 2: search Photos directly, judge clips from tiny frames, load only the winners ---------- */
if (isNativeApp && PcamPhotos) {
  const extOf = x => x.video ? '.MOV' : '.HEIC';
  const stubFile = x => ({ name: 'PH' + x.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 28) + extOf(x), size: 0, lastModified: x.wall, type: x.video ? 'video/quicktime' : 'image/heic', nid: x.id, ndur: x.dur || 0 });
  const toItems = list => list.map(x => ({ file: stubFile(x), wall: x.wall, src: 'meta', kind: x.screenshot ? 'screenshot' : x.screen ? 'screen' : null, fav: x.fav }));

  // judge a clip from a few small frames (no full download)
  const ncv = document.createElement('canvas'); ncv.width = GW; ncv.height = GH; const ng = ncv.getContext('2d', { willReadFrequently: true });
  const b64gray = async b64 => { if (!b64) return null; try { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const bm = await createImageBitmap(new Blob([u], { type: 'image/jpeg' })); const g = grayOf(ng, bm); bm.close && bm.close(); return g; } catch (e) { return null; } };
  const nCache = new Map();
  // step 3: what Apple's Vision saw in the clip
  const lookOf = fr => ({ labels: fr.labels || null, faces: fr.faces || 0, aesthetic: fr.aesthetic ?? null, utility: fr.utility ?? null });
  async function nativeScan(f, points) {
    if (nCache.has(f.nid)) return nCache.get(f.nid);
    const d = f.ndur || 0, still = !/^video/.test(f.type);
    let r;
    try {
      if (still || d < 1.2) {
        const fr = await PcamPhotos.frames({ id: f.nid, times: [still ? 0 : d / 2], size: 96, classify: true }), g = await b64gray(fr.frames[0]);
        r = g ? { dur: still ? 3 : d, sig: sigOf(g), moments: [{ t: 0, motion: still ? .12 : .1, ...frameStats(g) }] } : { dur: d, sig: null, moments: [{ t: 0, motion: .1, light: .5, sharp: .05 }] };
        Object.assign(r, lookOf(fr));
      } else {
        const ts = []; for (let i = 0; i < points; i++) { const t = Math.max(.35, d * (i + .5) / points - .5); ts.push(t, t + .25); }
        const fr = await PcamPhotos.frames({ id: f.nid, times: ts, size: 96, classify: true }), moments = []; let sig = null;
        for (let i = 0; i < points; i++) {
          const a = await b64gray(fr.frames[i * 2]), b = await b64gray(fr.frames[i * 2 + 1]); if (!a || !b) continue;
          if (!sig) sig = sigOf(a); let diff = 0; for (let k = 0; k < GN; k++) diff += Math.abs(a[k] - b[k]);
          moments.push({ t: ts[i * 2], motion: diff / GN, ...frameStats(a) });
        }
        r = { dur: d, sig, moments: moments.length ? moments : [{ t: Math.max(0, d / 2 - 1), motion: .15, light: .5, sharp: .05 }], ...lookOf(fr) };
      }
    } catch (e) { console.warn('frames', e); r = { dur: d, sig: null, moments: [{ t: Math.max(0, d / 2 - 1), motion: .15, light: .5, sharp: .05 }] }; }
    nCache.set(f.nid, r); return r;
  }
  const _quickScan = quickScan;
  quickScan = function (it, points) { return it.file && it.file.nid ? nativeScan(it.file, points) : _quickScan(it, points); };

  // load the full original only for the clips that made the cut (downloads from iCloud if needed)
  const fileUrl = p => Capacitor.convertFileSrc ? Capacitor.convertFileSrc(p) : p.replace(/^file:\/\//, 'capacitor://localhost/_capacitor_file_');
  const _importQuiet = importQuiet;
  importQuiet = async function (f) {
    if (!f || !f.nid) return _importQuiet(f);
    try {
      const r = await PcamPhotos.file({ id: f.nid });
      const blob = await (await fetch(fileUrl(r.path))).blob();
      const type = blob.type && blob.type !== 'application/octet-stream' ? blob.type : /\.(mov|qt)$/i.test(r.name) ? 'video/quicktime' : /\.mp4$/i.test(r.name) ? 'video/mp4' : /\.hei[cf]$/i.test(r.name) ? 'image/heic' : /\.png$/i.test(r.name) ? 'image/png' : 'image/jpeg';
      return _importQuiet(new File([blob], r.name, { type, lastModified: f.lastModified }));
    } catch (e) { console.warn('load', e); return null; }
  };

  // search: dates and/or album, straight from Photos
  window.nativeRoll = async function () {
    if (autoBusy) return status('Still making the last video…');
    let acc = (await PcamPhotos.access({ ask: true })).status;
    if (acc === 'denied' || acc === 'restricted') { showAuto(); return status('PCAM can\'t see your Photos — tap Open Settings in the sheet, then Photos → Full Access.'); }
    const o = autoOpt, q = {}, al = o.nAlbum || o.albumAsk;
    if (o.range) { q.from = o.range.from; q.to = o.range.to; }
    if (al) q.album = al;
    closeAuto(); busy(`Searching your camera roll${al ? ` (“${al}”)` : ''}${o.range ? ' for ' + o.range.label : ''}…`);
    let r; try { r = await PcamPhotos.list(q); } catch (e) { busy(false); return status('Could not search Photos: ' + e.message); }
    busy(false);
    if (r.noAlbum) { autoOpt.albumAsk = null; showAuto(); return status(`No album called “${r.noAlbum}” — pick one from the album list.`); }
    if (!r.items.length) { showAuto(); return status(`No videos or photos ${o.range ? 'filmed ' + o.range.label : ''}${al ? ' in “' + al + '”' : ''}${acc === 'limited' ? ' among the ones you shared with PCAM (Settings → PCAM → Photos → Full Access shows them all)' : ''}.`); }
    autoOpt.albums = null;
    status(`Found ${r.total} in your camera roll — picking the best…`);
    runAuto(toItems(r.items));
  };

  // the sheet: album list + “Search my camera roll”
  let nAlbums = null;
  const albumChips = () => {
    const box = $('#autoBox'), at = $('#auLib'); if (!box || !at || $('#auNAlb')) return;
    const cur = autoOpt.nAlbum || '';
    at.insertAdjacentHTML('afterend', `<div id="auNAlb"><h3>Album <span class="hint" style="text-transform:none;letter-spacing:0;font-weight:400">— optional</span></h3><div class="auTypes auAlb"><button class="small ${cur ? '' : 'on'}" data-na="">Whole camera roll</button>${(nAlbums || []).slice(0, 40).map(a => `<button class="small ${a.name === cur ? 'on' : ''}" data-na="${esc(a.name)}">${esc(a.name)} <span class="hint">${a.count}</span></button>`).join('')}</div></div>
      <div class="auGo" style="margin-top:8px"><button class="acc" id="auNGo">📱 Search my camera roll &amp; make it</button></div>`);
    box.querySelectorAll('[data-na]').forEach(b => b.onclick = () => { autoOpt.nAlbum = b.dataset.na || null; box.querySelectorAll('[data-na]').forEach(x => x.classList.toggle('on', x === b)); });
    $('#auNGo').onclick = () => { saveSheet(); nativeRoll(); };
    const roll = $('#auRoll'); if (roll) { roll.classList.remove('acc'); roll.textContent = '📷 Or pick clips yourself'; }
  };
  // read the sheet's fields into autoOpt (same as the sheet's own buttons do)
  const saveSheet = () => {
    const v = s => $(s) && $(s).value;
    autoOpt.script = (v('#auScript') || '').trim() || null; autoOpt.showScript = $('#auShow') ? $('#auShow').checked : true; autoOpt.voice = $('#auVoice') ? $('#auVoice').checked : false;
    autoOpt.len = +v('#auLen') || autoOpt.len; autoOpt.aspect = v('#auAsp') || autoOpt.aspect; autoOpt.title = (v('#auTitle') || '').trim() || null;
    const f = dOut(v('#auFrom')), t = dOut(v('#auTo'), true);
    autoOpt.range = f || t ? { from: f ?? dayStart(1990, 0, 1), to: t ?? dayEnd(...todayParts()), label: rangeLabel(f ?? t, t ?? dayEnd(...todayParts())) } : null;
  };
  const _showAuto2 = showAuto;
  showAuto = function () {
    const r = _showAuto2.apply(this, arguments);
    setTimeout(async () => {
      if (!$('#auLib')) return;
      if (!nAlbums) { try { const st = (await PcamPhotos.access({ ask: false })).status; if (st === 'all' || st === 'limited') nAlbums = (await PcamPhotos.albums()).albums; } catch (e) { nAlbums = []; } }
      albumChips();
    }, 60);
    return r;
  };
}
