/* PCAM cloud — sign in, projects that follow you between iPhone and computer, and clips in the cloud (Supabase). */
'use strict';

// Filled in once the Supabase project exists (both values are safe to publish: access is controlled by row-level security).
const SB_URL_DEFAULT = '';
const SB_KEY_DEFAULT = '';

const CL = {
  url: () => (localStorage.getItem('pcam.sbUrl') || SB_URL_DEFAULT).trim().replace(/\/+$/, ''),
  key: () => (localStorage.getItem('pcam.sbKey') || SB_KEY_DEFAULT).trim(),
  sess: (() => { try { return JSON.parse(localStorage.getItem('pcam.sbSess') || 'null'); } catch (e) { return null; } })(),
};
const cloudReady = () => !!(CL.url() && CL.key());
const signedIn = () => cloudReady() && !!(CL.sess && CL.sess.refresh);
const cloudMediaOn = () => localStorage.getItem('pcam.cloudMedia') !== '0';
const cloudLimit = () => (+localStorage.getItem('pcam.cloudLimitMB') || 50) * 1e6;
function deviceName() {
  const u = navigator.userAgent;
  const d = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows PC' : 'computer';
  const b = /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /FxiOS|Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : '';
  return d + (b ? ' · ' + b : '');
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const ago = t => { const s = (Date.now() - t) / 1000; return s < 50 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(t).toLocaleDateString(); };

/* ---------------- auth (Supabase GoTrue over plain fetch) ---------------- */
function setSess(s) { CL.sess = s; if (s) localStorage.setItem('pcam.sbSess', JSON.stringify(s)); else localStorage.removeItem('pcam.sbSess'); cloudBtn(); }
async function authCall(path, body) {
  const r = await fetch(CL.url() + '/auth/v1/' + path, { method: 'POST', headers: { apikey: CL.key(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.msg || j.error_description || j.message || j.error || 'HTTP ' + r.status); e.status = r.status; throw e; }
  return j;
}
function keepSession(j) { setSess({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() / 1000 + (j.expires_in || 3600), email: j.user && j.user.email, uid: j.user && j.user.id }); }
async function cloudSignIn(email, pw) { keepSession(await authCall('token?grant_type=password', { email, password: pw })); afterSignIn(); }
async function cloudSignUp(email, pw) {
  const j = await authCall('signup', { email, password: pw });
  if (j.access_token) { keepSession(j); afterSignIn(); return true; }
  return false; // the project asks people to confirm their email first
}
function cloudSignOut() { setSess(null); proj.synced = 0; saveProj(); cloudBtn('Signed out'); }
async function accessToken(force) {
  if (!signedIn()) throw new Error('Not signed in');
  if (force || CL.sess.exp - 90 < Date.now() / 1000) {
    try { const j = await authCall('token?grant_type=refresh_token', { refresh_token: CL.sess.refresh }); keepSession(j); }
    catch (e) { if (e.status === 400 || e.status === 401) { setSess(null); status('Your sign-in expired — sign in again (☁).'); } throw e; }
  }
  return CL.sess.access;
}
async function api(path, opts = {}, retry = true) {
  const r = await fetch(CL.url() + path, { ...opts, headers: { apikey: CL.key(), Authorization: 'Bearer ' + await accessToken(), ...(opts.headers || {}) } });
  if (r.status === 401 && retry) { await accessToken(true); return api(path, opts, false); }
  if (!r.ok) { const t = await r.text().catch(() => ''); let m = t; try { const j = JSON.parse(t); m = j.message || j.msg || j.error || t; } catch (e) { } const e = new Error(m || 'HTTP ' + r.status); e.status = r.status; throw e; }
  return r;
}

/* ---------------- projects ---------------- */
const proj = (() => { try { return { dirty: false, ...JSON.parse(localStorage.getItem('pcam.proj') || '{}') }; } catch (e) { return { dirty: false }; } })();
proj.name = proj.name || 'My video';
function saveProj() { localStorage.setItem('pcam.proj', JSON.stringify({ id: proj.id, name: proj.name, synced: proj.synced || 0 })); }
const blankState = () => ({ aspect: '9:16', clips: [], texts: [], audio: [], layers: [], markers: [], tracks: {}, notes: [], names: {}, fx: { grain: 0, vignette: 0, letterbox: 0 } });
const metaList = () => Object.values(assets).map(a => ({ id: a.id, name: a.name, size: a.size, type: a.type, duration: a.duration, cloud: a.cloud, cloudKind: a.cloudKind }));
let pushT = 0, pushing = false, syncMsg = '';
async function pushProject() {
  if (!signedIn() || pushing) return;
  if (!proj.id) { proj.id = newId(); saveProj(); }
  if (!navigator.onLine) { cloudBtn('Offline — will sync'); return; }
  pushing = true; cloudBtn('Saving…');
  const now = new Date().toISOString();
  try {
    await api('/rest/v1/projects', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id: proj.id, name: proj.name, data: { S, meta: metaList() }, device: deviceName(), updated_at: now }) });
    proj.synced = Date.parse(now); proj.dirty = false; saveProj(); cloudBtn('Saved');
  } catch (e) { console.warn(e); cloudBtn('Not saved — retrying'); clearTimeout(pushT); pushT = setTimeout(pushProject, 15000); if (e.status === 404 || /relation|does not exist/i.test(e.message)) status('Cloud: the projects table is missing — run supabase/setup.sql in your Supabase project.'); }
  finally { pushing = false; if (proj.dirty) { clearTimeout(pushT); pushT = setTimeout(pushProject, 2500); } }
}
const _saveCloud = save;
save = function () {
  _saveCloud();
  if (!signedIn() || loadingProject) return;
  proj.dirty = true; cloudBtn('Changes…'); clearTimeout(pushT); pushT = setTimeout(pushProject, 2500);
};
async function listProjects() { return (await api('/rest/v1/projects?select=id,name,device,updated_at&order=updated_at.desc')).json(); }
async function fetchProject(id) { const rows = await (await api('/rest/v1/projects?id=eq.' + encodeURIComponent(id) + '&select=*')).json(); return rows[0]; }
let loadingProject = false;
function loadProjectData(row) {
  loadingProject = true;
  try {
    stop();
    const d = row.data || {}, keep = {};
    for (const m of d.meta || []) { const a = assets[m.id]; if (a && !a.missing) keep[m.id] = a; }
    for (const k in assets) if (!keep[k]) { const a = assets[k]; if (a.el && a.el.pause) a.el.pause(); delete assets[k]; }
    for (const m of d.meta || []) { if (keep[m.id]) Object.assign(keep[m.id], { cloud: m.cloud, cloudKind: m.cloudKind }); else assets[m.id] = { ...m, missing: true }; }
    S = { ...blankState(), ...(d.S || {}) };
    proj.id = row.id; proj.name = row.name || 'My video'; proj.synced = Date.parse(row.updated_at) || Date.now(); proj.dirty = false; saveProj();
    sel = null; multi = []; undoStack.length = 0;
    afterLoad(); _saveCloud();
  } finally { loadingProject = false; }
  cloudBtn('Saved');
  relinkStored().then(() => fetchCloudMedia());
}
async function openProject(id) {
  if (proj.dirty) await pushProject();
  status('Opening project…');
  const row = await fetchProject(id); if (!row) return status('That project is gone.');
  loadProjectData(row);
  status(`Opened “${row.name}” (last edited on ${row.device || 'another device'}, ${ago(Date.parse(row.updated_at))}).`);
}
async function newProject() {
  if (proj.dirty) await pushProject();
  loadingProject = true;
  stop(); for (const k in assets) { const a = assets[k]; if (a.el && a.el.pause) a.el.pause(); delete assets[k]; }
  S = blankState(); sel = null; multi = []; undoStack.length = 0;
  proj.id = newId(); proj.name = 'Untitled ' + new Date().toLocaleDateString(); proj.synced = 0; saveProj();
  afterLoad(); _saveCloud(); loadingProject = false;
  if (signedIn()) pushProject();
  status('New project — import your clips to start.');
}
async function deleteProject(id) {
  const row = await fetchProject(id).catch(() => null);
  const paths = ((row && row.data && row.data.meta) || []).map(m => m.cloud).filter(Boolean);
  // only remove clips no other project uses
  if (paths.length) {
    const others = await (await api('/rest/v1/projects?select=data&id=neq.' + encodeURIComponent(id))).json().catch(() => []);
    const used = new Set(others.flatMap(o => ((o.data && o.data.meta) || []).map(m => m.cloud)));
    const gone = paths.filter(p => !used.has(p));
    if (gone.length) await api('/storage/v1/object/media', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: gone }) }).catch(e => console.warn(e));
  }
  await api('/rest/v1/projects?id=eq.' + encodeURIComponent(id), { method: 'DELETE' });
  if (id === proj.id) { proj.id = null; proj.synced = 0; saveProj(); }
}
// pick up changes made on the other device
let checking = false;
async function checkRemote(interactive) {
  if (!signedIn() || !proj.id || checking || !navigator.onLine) return;
  checking = true;
  try {
    const rows = await (await api('/rest/v1/projects?id=eq.' + encodeURIComponent(proj.id) + '&select=updated_at,device,name')).json();
    const r = rows[0];
    if (!r) { if (S.clips.length || S.texts.length) pushProject(); return; }
    const remote = Date.parse(r.updated_at);
    if (remote <= (proj.synced || 0) + 500) return;
    if (proj.dirty && !confirm(`“${r.name}” was changed on ${r.device || 'another device'} (${ago(remote)}).\n\nOK = load that version\nCancel = keep the one on this ${/iPhone|iPad|Android/.test(deviceName()) ? 'phone' : 'computer'} (it will replace the other)`)) { pushProject(); return; }
    const row = await fetchProject(proj.id); if (row) { loadProjectData(row); status(`Updated with your changes from ${row.device || 'your other device'}.`); }
  } catch (e) { console.warn(e); if (interactive) status('Cloud: ' + e.message); }
  finally { checking = false; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkRemote(); else if (proj.dirty) pushProject(); });
addEventListener('online', () => { if (proj.dirty) pushProject(); checkRemote(); fetchCloudMedia(); pumpUploads(); });
addEventListener('pagehide', () => { if (proj.dirty && signedIn()) pushProject(); });
setInterval(() => { if (document.visibilityState === 'visible') checkRemote(); }, 60000);

/* ---------------- clips in the cloud (Supabase Storage, bucket “media”) ---------------- */
const encPath = p => p.split('/').map(encodeURIComponent).join('/');
const safeName = n => n.replace(/[^\w.\-]+/g, '_').slice(-80) || 'clip';
const upQueue = []; let upBusy = false, needGesture = false;
function queueUpload(a) { if (!a || a.cloud || a._upQueued || !a.file || a.missing) return; a._upQueued = true; upQueue.push(a); pumpUploads(); }
function uploadBlob(path, blob, label) {
  return new Promise(async (res, rej) => {
    let tok; try { tok = await accessToken(); } catch (e) { return rej(e); }
    const x = new XMLHttpRequest();
    x.open('POST', CL.url() + '/storage/v1/object/media/' + encPath(path));
    x.setRequestHeader('apikey', CL.key()); x.setRequestHeader('Authorization', 'Bearer ' + tok);
    x.setRequestHeader('x-upsert', 'true'); x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
    x.upload.onprogress = e => { if (e.lengthComputable) cloudBtn(`Uploading ${label} ${Math.round(e.loaded / e.total * 100)}%`); };
    x.onload = () => x.status < 300 ? res() : rej(Object.assign(new Error((() => { try { const j = JSON.parse(x.responseText); return j.message || j.error || x.responseText; } catch (e) { return x.responseText || 'HTTP ' + x.status; } })()), { status: x.status }));
    x.onerror = () => rej(new Error('network error'));
    x.send(blob);
  });
}
async function pumpUploads() {
  if (upBusy || !signedIn() || !cloudMediaOn() || !navigator.onLine) return;
  const a = upQueue.find(x => !x.cloud && x.file && !x._upSkip); if (!a) { if (!pushing) cloudBtn(proj.dirty ? 'Changes…' : 'Saved'); return; }
  upBusy = true;
  try {
    const label = assetName(a).slice(0, 24), base = `${CL.sess.uid}/${a.id}/`;
    if (a.size <= cloudLimit() || a.type !== 'video') {
      if (a.size > cloudLimit()) { a._upSkip = true; status(`${a.name} is too big for cloud storage (${(a.size / 1e6).toFixed(0)} MB).`); }
      else { await uploadBlob(base + safeName(a.name), a.file, label); a.cloud = base + safeName(a.name); a.cloudKind = 'original'; }
    } else {
      cloudBtn(`Making cloud copy of ${label}…`);
      const blob = await makeCloudCopy(a, p => cloudBtn(`Cloud copy ${label} ${Math.round(p * 100)}%`));
      if (blob.size > cloudLimit()) { a._upSkip = true; status(`${a.name} is too long for free cloud storage even as a 720p copy — it stays on this device.`); }
      else { const ext = /mp4/.test(blob.type) ? 'mp4' : 'webm'; await uploadBlob(base + 'cloud-copy.' + ext, blob, label); a.cloud = base + 'cloud-copy.' + ext; a.cloudKind = 'copy'; }
    }
    if (a.cloud) { save(); upQueue.splice(upQueue.indexOf(a), 1); }
  } catch (e) {
    console.warn(e);
    if (e.name === 'NotAllowedError') { needGesture = true; cloudBtn('Tap to finish uploading'); upBusy = false; return; }
    a._upFails = (a._upFails || 0) + 1;
    if (/bucket|not found/i.test(e.message) && e.status === 400 || e.status === 404) status('Cloud: the “media” storage bucket is missing — run supabase/setup.sql in your Supabase project.');
    else if (e.status === 413 || /exceeded|too large|maximum allowed size/i.test(e.message)) { a._upSkip = true; status(`${a.name} is bigger than your Supabase file limit — it stays on this device.`); }
    else status(`Couldn't upload ${a.name} (${e.message}) — will try again.`);
    if (a._upFails > 3) a._upSkip = true;
  }
  upBusy = false;
  setTimeout(pumpUploads, 300);
}
// one reusable <video> for cloud copies: phones only let it play with sound after a tap, and remember that per element
let copyV = null, copySrc = null, copyDest = null;
function copyEl() {
  if (copyV) return copyV;
  copyV = document.createElement('video'); copyV.playsInline = true; copyV.setAttribute('playsinline', ''); copyV.preload = 'auto';
  copyV.style.cssText = 'position:fixed;left:-9999px;width:2px;height:2px'; document.body.appendChild(copyV);
  return copyV;
}
addEventListener('pointerdown', () => { if (!needGesture) return; needGesture = false; const v = copyEl(); const p = v.play(); if (p && p.catch) p.catch(() => { }); v.pause(); setTimeout(pumpUploads, 50); }, true);
async function makeCloudCopy(a, onPct) {
  const v = copyEl(); v.src = a.url;
  await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(new Error('cannot read this video')); });
  const sc = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * sc / 2) * 2, h = Math.round(v.videoHeight * sc / 2) * 2;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  const tracks = [...cv.captureStream(30).getVideoTracks()];
  try {
    ensureAudio();
    if (!copySrc) { copySrc = audioCtx.createMediaElementSource(v); copyDest = audioCtx.createMediaStreamDestination(); copySrc.connect(copyDest); }
    tracks.push(...copyDest.stream.getAudioTracks());
  } catch (e) { console.warn('no audio in cloud copy', e); }
  const mime = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('this browser cannot make video copies');
  const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 2_200_000, audioBitsPerSecond: 128000 });
  const chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const stopped = new Promise(r => rec.onstop = r);
  v.currentTime = 0;
  await v.play();                // throws NotAllowedError when the phone wants a tap first
  rec.start(1000);
  await new Promise(res => {
    const step = () => { g.drawImage(v, 0, 0, w, h); onPct(v.duration ? v.currentTime / v.duration : 0); if (v.ended || v.paused && v.currentTime >= v.duration - .05) return res(); v.requestVideoFrameCallback ? v.requestVideoFrameCallback(step) : requestAnimationFrame(step); };
    v.onended = () => res(); step();
  });
  rec.stop(); await stopped; v.pause(); v.removeAttribute('src'); v.load();
  return new Blob(chunks, { type: mime.split(';')[0] });
}
let fetchingMedia = false;
async function fetchCloudMedia() {
  if (fetchingMedia || !signedIn() || !navigator.onLine) return;
  const miss = Object.values(assets).filter(a => a.missing && a.cloud); if (!miss.length) return;
  fetchingMedia = true;
  try {
    let n = 0;
    for (const a of miss) {
      if (!a.missing) continue;
      cloudBtn(`Downloading ${assetName(a).slice(0, 24)} (${n + 1}/${miss.length})`);
      try {
        const blob = await (await api('/storage/v1/object/authenticated/media/' + encPath(a.cloud))).blob();
        const f = new File([blob], a.name, { type: blob.type || (a.type === 'video' ? 'video/mp4' : '') });
        const size = a.size; a.file = f; a.url = URL.createObjectURL(f); a.missing = false; a.fromCloud = a.cloudKind; loadAssetEl(a, false); a.size = size; n++;
      } catch (e) { console.warn(e); status(`Couldn't download ${a.name} from the cloud (${e.message}).`); }
    }
    if (n) status(`Downloaded ${n} clip${n > 1 ? 's' : ''} from the cloud${miss.some(a => a.cloudKind === 'copy') ? ' (long clips come as 720p cloud copies — re-import the original for full quality)' : ''}.`);
  } finally { fetchingMedia = false; cloudBtn(); }
}
// upload new imports a few seconds after they open
const _readyCloud = ready;
ready = function (a, autoAdd) { const r = _readyCloud(a, autoAdd); if (!a.fromCloud) setTimeout(() => queueUpload(a), 5000); return r; };

/* ---------------- after sign-in ---------------- */
async function afterSignIn() {
  cloudBtn('Signed in');
  try {
    const list = await listProjects();
    if (proj.id && list.some(p => p.id === proj.id)) await checkRemote(true);
    else if (S.clips.length || S.texts.length) { if (!proj.id) proj.id = newId(); saveProj(); await pushProject(); }
    else if (list.length) { showCloud(); }
    Object.values(assets).forEach(queueUpload);
    fetchCloudMedia();
  } catch (e) { status('Cloud: ' + e.message); }
}

/* ---------------- UI ---------------- */
$('#bImport').insertAdjacentHTML('beforebegin', '<button id="bCloud" title="Sign in to continue your projects on any device">☁ Sign in</button>');
document.body.insertAdjacentHTML('beforeend', '<div id="cloudBg"><div id="cloudBox" role="dialog" aria-label="Account and projects"></div></div>');
function cloudBtn(msg) {
  if (msg) syncMsg = msg;
  const b = $('#bCloud'); if (!b) return;
  if (!signedIn()) { b.textContent = '☁ Sign in'; b.classList.remove('on'); return; }
  b.classList.add('on');
  b.textContent = '☁ ' + (needGesture ? 'Tap to finish uploading' : syncMsg || 'Saved');
}
function showCloud(view) {
  const box = $('#cloudBox'); $('#cloudBg').classList.add('on');
  const close = '<button class="small cx" id="clX" title="Close">✕</button>';
  if (!cloudReady() || view === 'setup') {
    box.innerHTML = `${close}<h2>Connect your cloud</h2>
      <p class="hint">PCAM saves projects and clips to your own free Supabase project. Paste its two values (Supabase → Project Settings → API).</p>
      <label>Project URL<input id="clUrl" placeholder="https://xxxx.supabase.co" value="${esc(CL.url())}"></label>
      <label>anon public key<input id="clKey" placeholder="eyJhbGciOi…" value="${esc(CL.key())}"></label>
      <div class="row"><button class="acc" id="clSaveCfg">Connect</button></div>`;
    $('#clSaveCfg').onclick = () => { localStorage.setItem('pcam.sbUrl', $('#clUrl').value.trim()); localStorage.setItem('pcam.sbKey', $('#clKey').value.trim()); showCloud(); };
  } else if (!signedIn()) {
    box.innerHTML = `${close}<h2>Sign in</h2>
      <p class="hint">Use the same account on your iPhone and your computer — your projects and clips follow you.</p>
      <label>Email<input id="clEmail" type="email" autocomplete="email" inputmode="email" value="${esc(localStorage.getItem('pcam.lastEmail') || '')}"></label>
      <label>Password<input id="clPw" type="password" autocomplete="current-password"></label>
      <div class="row"><button class="acc" id="clIn">Sign in</button><button id="clUp">Create account</button></div>
      <div class="hint" id="clMsg"></div>
      <div class="hint" style="margin-top:14px">Your videos are stored in your own cloud account, not shared with anyone. <a href="#" id="clCfg">Cloud settings</a></div>`;
    const go = async up => {
      const em = $('#clEmail').value.trim(), pw = $('#clPw').value; const msg = $('#clMsg');
      if (!em || pw.length < 6) { msg.textContent = 'Enter your email and a password of at least 6 characters.'; return; }
      localStorage.setItem('pcam.lastEmail', em); msg.textContent = up ? 'Creating your account…' : 'Signing in…';
      try {
        if (up) { const ok = await cloudSignUp(em, pw); if (!ok) { msg.textContent = 'Check your email and tap the confirmation link, then come back and sign in.'; return; } }
        else await cloudSignIn(em, pw);
        if ($('#cloudBg').classList.contains('on')) showCloud();
      } catch (e) { msg.textContent = /invalid login/i.test(e.message) ? 'Wrong email or password.' : /not confirmed/i.test(e.message) ? 'Confirm your email first (check your inbox), then sign in.' : e.message; }
    };
    $('#clIn').onclick = () => go(false); $('#clUp').onclick = () => go(true);
    $('#clPw').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') go(false); };
    $('#clEmail').onkeydown = e => e.stopPropagation();
    $('#clCfg').onclick = e => { e.preventDefault(); showCloud('setup'); };
  } else {
    const waiting = Object.values(assets).filter(a => a.file && !a.cloud && !a._upSkip).length;
    box.innerHTML = `${close}<h2>Your projects</h2>
      <div class="hint">Signed in as <b>${esc(CL.sess.email || '')}</b> · ${esc(deviceName())}</div>
      <div class="row" style="margin:10px 0"><label style="flex:1">This project<input id="clName" value="${esc(proj.name)}"></label></div>
      <div class="row"><button class="acc" id="clNew">＋ New project</button><button id="clSync">↻ Sync now</button></div>
      <div id="clList" class="hint">Loading…</div>
      <h3>Clips in the cloud</h3>
      <label class="chk"><input type="checkbox" id="clMedia" ${cloudMediaOn() ? 'checked' : ''}> Upload my clips so projects open with them on my other devices</label>
      <div class="hint">${waiting ? `${waiting} clip${waiting > 1 ? 's' : ''} waiting to upload — keep PCAM open.` : 'All clips are uploaded.'} Free plan: files up to 50 MB go up as they are; longer clips get a 720p cloud copy for editing elsewhere (the device with the original still exports in full quality).</div>
      <div class="row" style="margin-top:14px"><button id="clOut">Sign out</button></div>`;
    $('#clName').onchange = e => { proj.name = e.target.value.trim() || 'My video'; saveProj(); proj.dirty = true; pushProject(); };
    $('#clName').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); };
    $('#clNew').onclick = () => { closeCloud(); newProject(); };
    $('#clSync').onclick = async () => { await pushProject(); await checkRemote(true); fetchCloudMedia(); pumpUploads(); showCloud(); };
    $('#clMedia').onchange = e => { localStorage.setItem('pcam.cloudMedia', e.target.checked ? '1' : '0'); if (e.target.checked) { Object.values(assets).forEach(queueUpload); pumpUploads(); } };
    $('#clOut').onclick = () => { cloudSignOut(); showCloud(); };
    listProjects().then(list => {
      const el = $('#clList'); if (!el) return;
      if (!list.length) { el.textContent = 'No projects in the cloud yet — this one will be saved automatically.'; return; }
      el.innerHTML = list.map(p => `<div class="clp${p.id === proj.id ? ' on' : ''}" data-id="${p.id}"><div class="clpt"><b>${esc(p.name || 'Untitled')}</b><span>${esc(p.device || '')} · ${ago(Date.parse(p.updated_at))}</span></div>${p.id === proj.id ? '<span class="hint">open</span>' : '<button class="small" data-open>Open</button>'}<button class="small dots" data-del title="Delete project">🗑</button></div>`).join('');
      el.querySelectorAll('.clp').forEach(r => {
        const id = r.dataset.id, o = r.querySelector('[data-open]');
        if (o) o.onclick = () => { closeCloud(); openProject(id).catch(e => status('Cloud: ' + e.message)); };
        r.querySelector('[data-del]').onclick = async () => { if (!confirm('Delete this project from the cloud? Its uploaded clips are removed too (files on your devices stay).')) return; await deleteProject(id).catch(e => status('Cloud: ' + e.message)); showCloud(); };
      });
    }).catch(e => { const el = $('#clList'); if (el) el.textContent = 'Could not load projects: ' + e.message; });
  }
  const x = $('#clX'); if (x) x.onclick = closeCloud;
}
const closeCloud = () => $('#cloudBg').classList.remove('on');
$('#cloudBg').addEventListener('pointerdown', e => { if (e.target.id === 'cloudBg') closeCloud(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#cloudBg').classList.contains('on')) { e.stopImmediatePropagation(); closeCloud(); } }, true);
$('#bCloud').onclick = () => { if (needGesture) { needGesture = false; const v = copyEl(); const p = v.play(); if (p && p.catch) p.catch(() => { }); v.pause(); pumpUploads(); return; } showCloud(); };
CMDS.unshift(
  [/^(sign in|log in|login|account|sync|cloud|my projects|projects)$/, () => { showCloud(); return 'Opened your account.'; }],
  [/^new project$/, () => { newProject(); return 'New project.'; }],
);

/* ---------------- start ---------------- */
cloudBtn();
if (signedIn()) setTimeout(() => {
  if (proj.id) checkRemote(true).then(() => fetchCloudMedia());
  else if (S.clips.length || S.texts.length) { proj.id = newId(); saveProj(); pushProject(); }
  else listProjects().then(l => { if (l.length) showCloud(); }).catch(() => { });
  Object.values(assets).forEach(queueUpload);
}, 1500);
