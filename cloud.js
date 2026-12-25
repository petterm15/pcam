/* PCAM cloud — sign in with Google; projects and clips are saved to each person's OWN Google Drive
   (a “PCAM” folder), so they follow you between iPhone and computer. No server of our own. */
'use strict';

// The Google Cloud “OAuth client ID” for PCAM (a public value; it only says which app is asking).
const GOOGLE_CLIENT_ID_DEFAULT = '891269788141-tm59c749fbng360daoo28itfdlbsedts.apps.googleusercontent.com';
const GD_SCOPE = 'https://www.googleapis.com/auth/drive.file';   // only files PCAM itself creates — PCAM can't see anything else in your Drive
const GAPI = 'https://www.googleapis.com';

const CL = {
  cid: () => (localStorage.getItem('pcam.gClientId') || GOOGLE_CLIENT_ID_DEFAULT).trim(),
  acct: (() => { try { return JSON.parse(localStorage.getItem('pcam.gAcct') || 'null'); } catch (e) { return null; } })(),   // {email, name, folder}
  tok: (() => { try { return JSON.parse(localStorage.getItem('pcam.gTok') || 'null'); } catch (e) { return null; } })(), // {t, exp}
};
const cloudReady = () => !!CL.cid();
const signedIn = () => cloudReady() && !!(CL.acct && CL.acct.email);
const hasToken = () => !!(CL.tok && CL.tok.t && CL.tok.exp - 60 > Date.now() / 1000);
const cloudMediaOn = () => localStorage.getItem('pcam.cloudMedia') !== '0';
const fullQualityUp = () => localStorage.getItem('pcam.fullUp') !== '0';                                     // upload originals, not 540p copies
const ORIGINAL_MAX = () => (fullQualityUp() ? 4000 : 15) * 1e6;                                                // Drive takes files up to 5 TB; 4 GB keeps phones happy
const COPY_EDGE = 960, COPY_VBPS = 1_200_000, COPY_ABPS = 96000;                                               // 540p cloud copies ≈ 10 MB/min
function deviceName() {
  const u = navigator.userAgent;
  const d = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows PC' : 'computer';
  const b = /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /FxiOS|Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : '';
  return d + (b ? ' · ' + b : '');
}
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const ago = t => { const s = (Date.now() - t) / 1000; return s < 50 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : new Date(t).toLocaleDateString(); };
const fmtMB = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.round(b / 1e6) + ' MB';

/* ---------------- sign in with Google (Google Identity Services, token model) ---------------- */
function setAcct(a) { CL.acct = a; if (a) localStorage.setItem('pcam.gAcct', JSON.stringify(a)); else localStorage.removeItem('pcam.gAcct'); cloudBtn(); }
function setTok(t) { CL.tok = t; if (t) localStorage.setItem('pcam.gTok', JSON.stringify(t)); else localStorage.removeItem('pcam.gTok'); }
let gisP = null;
function loadGIS() {
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  return gisP || (gisP = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => res(); s.onerror = () => { gisP = null; rej(new Error('could not reach Google — are you online?')); };
    document.head.appendChild(s);
  }));
}
// Must run from a tap: Google opens a small window (it closes by itself if you already said yes before)
const gisOk = () => !!(window.google && google.accounts && google.accounts.oauth2);
function getToken(interactive) {
  if (!gisOk()) return loadGIS().then(() => reqToken(interactive));   // first time only; PCAM preloads it so a tap opens Google straight away
  return reqToken(interactive);
}
function reqToken(interactive) {
  return new Promise((res, rej) => {
    const tc = google.accounts.oauth2.initTokenClient({
      client_id: CL.cid(), scope: GD_SCOPE,
      callback: r => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, GD_SCOPE)) return rej(new Error('PCAM needs permission to save to your Google Drive — tick the box when Google asks.'));
        setTok({ t: r.access_token, exp: Date.now() / 1000 + (+r.expires_in || 3600) }); res(r.access_token);
      },
      error_callback: e => rej(new Error(e && e.type === 'popup_closed' ? 'Sign-in window closed.' : e && e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google window — allow pop-ups for PCAM and try again.' : (e && e.message) || 'Google sign-in failed')),
    });
    tc.requestAccessToken({ prompt: interactive ? 'select_account' : '', ...(CL.acct && CL.acct.email && !interactive ? { login_hint: CL.acct.email } : {}) });
  });
}
async function cloudSignIn() {
  await getToken(true);   // called straight from the tap
  const ab = await (await api('/drive/v3/about?fields=user(emailAddress,displayName),storageQuota')).json();
  const email = ab.user && ab.user.emailAddress;
  const same = CL.acct && CL.acct.email === email;
  setAcct({ email, name: ab.user && ab.user.displayName, folder: same ? CL.acct.folder : null });
  needTap = false; afterSignIn();
}
// back after an hour (Google's limit) or after reopening PCAM: one tap on ☁ refreshes it
let needTap = false;
async function resumeToken() { await getToken(false); needTap = false; cloudBtn('Syncing…'); syncAll(); }
function cloudSignOut() {
  const t = CL.tok && CL.tok.t; setTok(null); setAcct(null); for (const k in clipMap) delete clipMap[k]; keepClipMap(); proj.synced = 0; projFile = {}; saveProj(); cloudBtn('Signed out');
  try { if (t && window.google && google.accounts.oauth2.revoke) google.accounts.oauth2.revoke(t, () => { }); } catch (e) { }
}
async function api(path, opts = {}) {
  if (!hasToken()) { needTap = true; cloudBtn(); throw Object.assign(new Error('Tap ☁ to keep syncing'), { needTap: true }); }
  const r = await fetch(path.startsWith('http') ? path : GAPI + path, { ...opts, headers: { Authorization: 'Bearer ' + CL.tok.t, ...(opts.headers || {}) } });
  if (r.status === 401) { setTok(null); needTap = true; cloudBtn(); throw Object.assign(new Error('Tap ☁ to keep syncing'), { needTap: true, status: 401 }); }
  if (!r.ok) {
    const t = await r.text().catch(() => ''); let m = t; try { const j = JSON.parse(t); m = (j.error && (j.error.message || j.error)) || t; } catch (e) { }
    const e = new Error(m || 'HTTP ' + r.status); e.status = r.status; if (/storageQuotaExceeded|quota/i.test(t) && r.status === 403) e.full = true; throw e;
  }
  return r;
}

/* ---------------- Drive files: one “PCAM” folder; a .json file per project, the clips next to it ---------------- */
const q = s => encodeURIComponent(s);
let folderP = null;   // one lookup at a time, so there's only ever one PCAM folder
function folderId() {
  if (CL.acct.folder) return Promise.resolve(CL.acct.folder);
  return folderP || (folderP = findOrMakeFolder().finally(() => { folderP = null; }));
}
async function findOrMakeFolder() {
  const l = await (await api(`/drive/v3/files?q=${q("name='PCAM' and mimeType='application/vnd.google-apps.folder' and trashed=false")}&fields=files(id)&spaces=drive`)).json();
  let id = l.files && l.files[0] && l.files[0].id;
  if (!id) id = (await (await api('/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'PCAM', mimeType: 'application/vnd.google-apps.folder', description: 'Projects and clips from PCAM - Video Editor' }) })).json()).id;
  setAcct({ ...CL.acct, folder: id }); return id;
}
function multipart(meta, body, type = 'application/json') {
  const b = 'pcam' + Math.random().toString(36).slice(2);
  return { headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${type}\r\n\r\n`, body, `\r\n--${b}--`]) };
}
let projFile = {};   // project id -> Drive file id
const rowOf = f => ({ id: f.appProperties.pid, fileId: f.id, name: f.appProperties.pname || f.name.replace(/\.pcam\.json$/, ''), device: f.appProperties.device, updated_at: new Date(+f.appProperties.updated || Date.parse(f.modifiedTime)).toISOString() });
async function listProjects() {
  const fid = await folderId();
  const l = await (await api(`/drive/v3/files?q=${q(`'${fid}' in parents and trashed=false and appProperties has { key='pcam' and value='project' }`)}&fields=files(id,name,modifiedTime,appProperties)&pageSize=200&spaces=drive`)).json();
  const rows = (l.files || []).filter(f => f.appProperties && f.appProperties.pid).map(rowOf).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  rows.forEach(r => projFile[r.id] = r.fileId);
  return rows;
}
async function findProjectFile(id) {
  if (projFile[id]) return projFile[id];
  const fid = await folderId();
  const l = await (await api(`/drive/v3/files?q=${q(`'${fid}' in parents and trashed=false and appProperties has { key='pid' and value='${id}' }`)}&fields=files(id)&spaces=drive`)).json();
  return projFile[id] = l.files && l.files[0] && l.files[0].id;
}
async function projectMeta(id) {
  const f = await findProjectFile(id); if (!f) return null;
  try { return rowOf(await (await api(`/drive/v3/files/${f}?fields=id,name,modifiedTime,appProperties,trashed`)).json()); }
  catch (e) { if (e.status === 404) { delete projFile[id]; return null; } throw e; }
}
async function fetchProject(id) {
  const m = await projectMeta(id); if (!m) return null;
  const data = await (await api(`/drive/v3/files/${m.fileId}?alt=media`)).json();
  return { ...m, data };
}
async function writeProject(id, name, data, updated) {
  const meta = { name: `${name}.pcam.json`, mimeType: 'application/json', appProperties: { pcam: 'project', pid: id, pname: name.slice(0, 100), device: deviceName(), updated: String(updated) } };
  const fileId = await findProjectFile(id);
  if (fileId) { const m = multipart(meta, JSON.stringify(data)); await api(`/upload/drive/v3/files/${fileId}?uploadType=multipart&fields=id`, { method: 'PATCH', headers: m.headers, body: m.body }); }
  else { const m = multipart({ ...meta, parents: [await folderId()] }, JSON.stringify(data)); projFile[id] = (await (await api('/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: m.headers, body: m.body })).json()).id; }
}

/* ---------------- projects ---------------- */
const proj = (() => { try { return { dirty: false, ...JSON.parse(localStorage.getItem('pcam.proj') || '{}') }; } catch (e) { return { dirty: false }; } })();
proj.name = proj.name || 'My video';
function saveProj() { localStorage.setItem('pcam.proj', JSON.stringify({ id: proj.id, name: proj.name, synced: proj.synced || 0 })); }
const blankState = () => ({ aspect: '9:16', clips: [], texts: [], audio: [], layers: [], markers: [], tracks: {}, notes: [], names: {}, fx: { grain: 0, vignette: 0, letterbox: 0 } });
const metaList = () => Object.values(assets).map(a => ({ id: a.id, name: a.name, size: a.size, type: a.type, duration: a.duration, cloud: a.cloud, cloudKind: a.cloudKind, cloudSize: a.cloudSize }));
let pushT = 0, pushing = false, syncMsg = '';
async function pushProject() {
  if (!signedIn() || pushing) return;
  if (!proj.id) { proj.id = newId(); saveProj(); }
  if (!navigator.onLine) { cloudBtn('Offline — will sync'); return; }
  if (!hasToken()) { needTap = true; cloudBtn(); return; }
  pushing = true; cloudBtn('Saving…');
  const now = Date.now();
  try {
    await writeProject(proj.id, proj.name, { S, meta: metaList() }, now);
    proj.synced = now; proj.dirty = false; saveProj(); cloudBtn('Saved');
  } catch (e) { console.warn(e); if (!e.needTap) { cloudBtn('Not saved — retrying'); clearTimeout(pushT); pushT = setTimeout(pushProject, 15000); if (e.full) status('Your Google Drive is full — the project could not be saved to it.'); } }
  finally { pushing = false; if (proj.dirty && hasToken()) { clearTimeout(pushT); pushT = setTimeout(pushProject, 2500); } }
}
const _saveCloud = save;
save = function () {
  _saveCloud();
  if (!signedIn() || loadingProject) return;
  proj.dirty = true; cloudBtn('Changes…'); clearTimeout(pushT); pushT = setTimeout(pushProject, 2500);
};
let loadingProject = false;
function loadProjectData(row) {
  loadingProject = true;
  try {
    stop();
    const d = row.data || {}, keep = {};
    for (const m of d.meta || []) { const a = assets[m.id]; if (a && !a.missing) keep[m.id] = a; }
    for (const k in assets) if (!keep[k]) { const a = assets[k]; if (a.el && a.el.pause) a.el.pause(); delete assets[k]; }
    for (const m of d.meta || []) { if (keep[m.id]) Object.assign(keep[m.id], { cloud: m.cloud, cloudKind: m.cloudKind, cloudSize: m.cloudSize }); else assets[m.id] = { ...m, missing: true }; }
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
async function allProjectData() { const rows = await listProjects(); const out = []; for (const r of rows) { try { out.push({ ...r, data: await (await api(`/drive/v3/files/${r.fileId}?alt=media`)).json() }); } catch (e) { console.warn(e); } } return out; }
async function deleteProject(id) {
  const rows = await allProjectData(), me = rows.find(r => r.id === id);
  const used = new Set(rows.filter(r => r.id !== id).flatMap(r => ((r.data && r.data.meta) || []).map(m => m.cloud)));
  for (const m of ((me && me.data && me.data.meta) || [])) if (m.cloud && !used.has(m.cloud)) { await api(`/drive/v3/files/${m.cloud}`, { method: 'DELETE' }).catch(e => console.warn(e)); forgetClip(m.cloud); }
  if (me) await api(`/drive/v3/files/${me.fileId}`, { method: 'DELETE' });
  delete projFile[id]; usageCache.t = 0;
  if (id === proj.id) { proj.id = null; proj.synced = 0; saveProj(); }
}
// pick up changes made on the other device
let checking = false;
async function checkRemote(interactive) {
  if (!signedIn() || !proj.id || checking || !navigator.onLine || !hasToken()) return;
  checking = true;
  try {
    const r = await projectMeta(proj.id);
    if (!r) { if (S.clips.length || S.texts.length) pushProject(); return; }
    const remote = Date.parse(r.updated_at);
    if (remote <= (proj.synced || 0) + 500) return;
    if (proj.dirty && !confirm(`“${r.name}” was changed on ${r.device || 'another device'} (${ago(remote)}).\n\nOK = load that version\nCancel = keep the one on this ${/iPhone|iPad|Android/.test(deviceName()) ? 'phone' : 'computer'} (it will replace the other)`)) { pushProject(); return; }
    const row = await fetchProject(proj.id); if (row) { loadProjectData(row); status(`Updated with your changes from ${row.device || 'your other device'}.`); }
  } catch (e) { console.warn(e); if (interactive && !e.needTap) status('Cloud: ' + e.message); }
  finally { checking = false; }
}
function syncAll() { if (proj.dirty) pushProject(); checkRemote(true).then(() => fetchCloudMedia()); Object.values(assets).forEach(queueUpload); pumpUploads(); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkRemote(); else if (proj.dirty) pushProject(); });
addEventListener('online', () => { if (proj.dirty) pushProject(); checkRemote(); fetchCloudMedia(); pumpUploads(); });
addEventListener('pagehide', () => { if (proj.dirty && signedIn()) pushProject(); });
setInterval(() => { if (document.visibilityState === 'visible') { checkRemote(); if (signedIn() && !hasToken() && !needTap) { needTap = true; cloudBtn(); } } }, 60000);

/* ---------------- clips in your Drive ---------------- */
const upQueue = []; let upBusy = false, needGesture = false;
// which clips are already in Drive (survives reloads, so nothing is uploaded twice)
const clipMap = (() => { try { return JSON.parse(localStorage.getItem('pcam.gClips') || '{}'); } catch (e) { return {}; } })();
const keepClipMap = () => localStorage.setItem('pcam.gClips', JSON.stringify(clipMap));
function queueUpload(a) {
  if (a && !a.cloud && clipMap[a.id]) { Object.assign(a, clipMap[a.id]); return; }
  if (!a || a.cloud || a._upQueued || !a.file || a.missing) return; a._upQueued = true; upQueue.push(a); pumpUploads(); }
// resumable upload: ask Drive for an upload address, then send the file there (with progress)
async function uploadBlob(name, blob, label, aid) {
  const meta = { name, parents: [await folderId()], appProperties: { pcam: 'clip', aid }, description: 'PCAM clip' };
  const r = await api('/upload/drive/v3/files?uploadType=resumable&fields=id,size', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type || 'application/octet-stream', 'X-Upload-Content-Length': String(blob.size) }, body: JSON.stringify(meta) });
  const loc = r.headers.get('Location'); if (!loc) throw new Error('Drive did not give an upload address');
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open('PUT', loc); x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
    x.upload.onprogress = e => { if (e.lengthComputable) cloudBtn(`Uploading ${label} ${Math.round(e.loaded / e.total * 100)}%`); };
    x.onload = () => { if (x.status < 300) { try { res(JSON.parse(x.responseText).id); } catch (e) { rej(new Error('bad reply from Drive')); } } else rej(Object.assign(new Error((() => { try { return JSON.parse(x.responseText).error.message; } catch (e) { return 'HTTP ' + x.status; } })()), { status: x.status, full: /quota/i.test(x.responseText) })); };
    x.onerror = () => rej(new Error('network error'));
    x.send(blob);
  });
}
const safeName = n => n.replace(/[\\/:*?"<>|]+/g, '_').slice(-100) || 'clip';
async function pumpUploads() {
  if (upBusy || !signedIn() || !cloudMediaOn() || !navigator.onLine || !hasToken()) return;
  const a = upQueue.find(x => !x.cloud && x.file && !x._upSkip); if (!a) { if (!pushing) cloudBtn(proj.dirty ? 'Changes…' : 'Saved'); return; }
  upBusy = true;
  try {
    const label = assetName(a).slice(0, 24);
    const room = await driveRoom();
    if (room < Math.min(a.size, 5e6)) { a._upSkip = true; status(`Your Google Drive is full — ${a.name} stays on this device. Free up space in Drive, or ☁ → Free up space.`); upBusy = false; return; }
    let blob = a.file, kind = 'original', name = safeName(a.name);
    if (a.type === 'video' && (a.size > ORIGINAL_MAX() || a.size > room)) {
      cloudBtn(`Making cloud copy of ${label}…`);
      blob = await makeCloudCopy(a, p => cloudBtn(`Cloud copy ${label} ${Math.round(p * 100)}%`)); kind = 'copy';
      name = safeName(a.name.replace(/\.\w+$/, '')) + ' (540p copy).' + (/mp4/.test(blob.type) ? 'mp4' : 'webm');
    }
    if (blob.size > room) { a._upSkip = true; status(`${a.name} doesn't fit in your Google Drive — it stays on this device.`); }
    else { a.cloud = await uploadBlob(name, blob, label, a.id); a.cloudKind = kind; a.cloudSize = blob.size; clipMap[a.id] = { cloud: a.cloud, cloudKind: kind, cloudSize: blob.size }; keepClipMap(); usageCache.t = 0; save(); upQueue.splice(upQueue.indexOf(a), 1); }
  } catch (e) {
    console.warn(e);
    if (e.needTap) { upBusy = false; return; }
    if (e.name === 'NotAllowedError') { needGesture = true; cloudBtn('Tap to finish uploading'); upBusy = false; return; }
    a._upFails = (a._upFails || 0) + 1;
    if (e.full) { a._upSkip = true; status(`Your Google Drive is full — ${a.name} stays on this device.`); }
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
  const sc = Math.min(1, COPY_EDGE / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * sc / 2) * 2, h = Math.round(v.videoHeight * sc / 2) * 2;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  const tracks = [...cv.captureStream(30).getVideoTracks()];
  try {
    ensureAudio();
    if (!copySrc) { copySrc = audioCtx.createMediaElementSource(v); copyDest = audioCtx.createMediaStreamDestination(); copySrc.connect(copyDest); }
    tracks.push(...copyDest.stream.getAudioTracks());
  } catch (e) { console.warn('no audio in cloud copy', e); }
  const mime = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
  if (!mime) throw new Error('this browser cannot make video copies');
  const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: COPY_VBPS, audioBitsPerSecond: COPY_ABPS });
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
  if (fetchingMedia || !signedIn() || !navigator.onLine || !hasToken()) return;
  const miss = Object.values(assets).filter(a => a.missing && a.cloud); if (!miss.length) return;
  fetchingMedia = true;
  try {
    let n = 0;
    for (const a of miss) {
      if (!a.missing) continue;
      cloudBtn(`Downloading ${assetName(a).slice(0, 24)} (${n + 1}/${miss.length})`);
      try {
        const blob = await (await api(`/drive/v3/files/${a.cloud}?alt=media`)).blob();
        const f = new File([blob], a.name, { type: blob.type || (a.type === 'video' ? 'video/mp4' : '') });
        const size = a.size; a.file = f; a.url = URL.createObjectURL(f); a.missing = false; a.fromCloud = a.cloudKind; loadAssetEl(a, false); a.size = size; n++; clipMap[a.id] = { cloud: a.cloud, cloudKind: a.cloudKind, cloudSize: a.cloudSize }; keepClipMap();
      } catch (e) { console.warn(e); if (e.needTap) break; status(`Couldn't download ${a.name} from your Drive (${e.status === 404 ? 'it was deleted from Drive' : e.message}).`); }
    }
    if (n) status(`Downloaded ${n} clip${n > 1 ? 's' : ''} from your Google Drive${miss.some(a => a.cloudKind === 'copy') ? ' (some came as small 540p copies — import the original for a full-quality export)' : ''}.`);
  } finally { fetchingMedia = false; cloudBtn(); }
}
// upload new imports a few seconds after they open
function forgetClip(fileId) { for (const k in clipMap) if (clipMap[k].cloud === fileId) delete clipMap[k]; keepClipMap(); for (const a of Object.values(assets)) if (a.cloud === fileId) { a.cloud = a.cloudKind = a.cloudSize = undefined; } }
const _readyCloud = ready;
ready = function (a, autoAdd) { const r = _readyCloud(a, autoAdd); if (!a.fromCloud) setTimeout(() => queueUpload(a), 5000); return r; };

/* ---------------- space ---------------- */
const usageCache = { t: 0, quota: null, pcam: 0 };
async function driveQuota() {
  if (Date.now() - usageCache.t < 30000 && usageCache.quota) return usageCache.quota;
  const ab = await (await api('/drive/v3/about?fields=storageQuota')).json();
  usageCache.quota = ab.storageQuota || {}; usageCache.t = Date.now(); return usageCache.quota;
}
async function driveRoom() { const s = await driveQuota(); return s.limit ? Math.max(0, +s.limit - +(s.usage || 0)) : Infinity; }
async function pcamUsage() {
  const fid = await folderId(); let n = 0, tok = '';
  do {
    const l = await (await api(`/drive/v3/files?q=${q(`'${fid}' in parents and trashed=false`)}&fields=nextPageToken,files(size)&pageSize=1000&spaces=drive${tok ? '&pageToken=' + tok : ''}`)).json();
    n += (l.files || []).reduce((s, f) => s + (+f.size || 0), 0); tok = l.nextPageToken || '';
  } while (tok);
  return n;
}
// remove the Drive clips of projects nobody opened for a while (the projects stay; clips stay on the devices that have them)
async function freeCloudSpace(days = 14) {
  const rows = await allProjectData(), cutoff = Date.now() - days * 864e5;
  const fresh = r => Date.parse(r.updated_at) >= cutoff || r.id === proj.id;
  const recent = new Set(rows.filter(fresh).flatMap(r => ((r.data && r.data.meta) || []).map(m => m.cloud).filter(Boolean)));
  let freed = 0; const gone = new Set();
  for (const r of rows) {
    if (fresh(r)) continue;
    const meta = (r.data && r.data.meta) || [], drop = meta.filter(m => m.cloud && !recent.has(m.cloud));
    if (!drop.length) continue;
    for (const m of drop) if (!gone.has(m.cloud)) { await api(`/drive/v3/files/${m.cloud}`, { method: 'DELETE' }).catch(e => console.warn(e)); gone.add(m.cloud); freed += m.cloudSize || 0; forgetClip(m.cloud); }
    const data = { ...r.data, meta: meta.map(m => m.cloud && !recent.has(m.cloud) ? { ...m, cloud: undefined, cloudKind: undefined, cloudSize: undefined } : m) };
    await writeProject(r.id, r.name, data, Date.parse(r.updated_at));
  }
  usageCache.t = 0;
  return gone.size ? `Freed ${fmtMB(freed)} (${gone.size} clip${gone.size > 1 ? 's' : ''} from projects not opened for ${days} days).` : `Nothing to free — all your Drive clips belong to projects opened in the last ${days} days.`;
}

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
  } catch (e) { if (!e.needTap) status('Cloud: ' + e.message); }
}

/* ---------------- UI ---------------- */
$('#bImport').insertAdjacentHTML('beforebegin', '<button id="bCloud" title="Sign in with Google to continue your projects on any device">☁ Sign in</button>');
document.body.insertAdjacentHTML('beforeend', '<div id="cloudBg"><div id="cloudBox" role="dialog" aria-label="Account and projects"></div></div>');
function cloudBtn(msg) {
  if (msg) syncMsg = msg;
  const b = $('#bCloud'); if (!b) return;
  if (!signedIn()) { b.textContent = '☁ Sign in'; b.classList.remove('on', 'tap'); return; }
  b.classList.add('on');
  const tap = !hasToken() || needTap; b.classList.toggle('tap', tap);
  b.textContent = '☁ ' + (tap ? 'Tap to sync' : needGesture ? 'Tap to finish uploading' : syncMsg || 'Saved');
}
const GBTN = '<b class="gG">G</b>';
function showCloud(view) {
  const box = $('#cloudBox'); $('#cloudBg').classList.add('on');
  const close = '<button class="small cx" id="clX" title="Close">✕</button>';
  if (!cloudReady() || view === 'setup') {
    box.innerHTML = `${close}<h2>Connect Google Drive</h2>
      <p class="hint">PCAM saves projects to each person's own Google Drive. The app's owner sets this up once: paste PCAM's Google <b>OAuth client ID</b> (see <a href="https://github.com/petterm15/pcam/blob/main/GOOGLE-DRIVE-SETUP.md" target="_blank" rel="noopener">the setup steps</a>).</p>
      <label>OAuth client ID<input id="clCid" placeholder="1234567890-abc….apps.googleusercontent.com" value="${esc(CL.cid())}"></label>
      <div class="row"><button class="acc" id="clSaveCfg">Save</button></div>`;
    $('#clCid').onkeydown = e => e.stopPropagation();
    $('#clSaveCfg').onclick = () => { localStorage.setItem('pcam.gClientId', $('#clCid').value.trim()); showCloud(); };
  } else if (!signedIn()) {
    box.innerHTML = `${close}<h2>Sign in</h2>
      <p class="hint">Sign in with Google on your iPhone and your computer — your projects and clips are saved to <b>your own Google Drive</b> (a “PCAM” folder) and follow you.</p>
      <div id="clOauth"><button class="oauth" id="clGoogle">${GBTN} Continue with Google</button></div>
      <div class="hint clErr" id="clMsg"></div>
      <div class="hint" style="margin-top:14px">PCAM can only see the files it saves itself — nothing else in your Drive. Free Google accounts have 15 GB. <a href="./privacy.html" target="_blank">Privacy</a> · <a href="#" id="clCfg">Settings</a></div>`;
    $('#clGoogle').onclick = async () => {
      const msg = $('#clMsg'); msg.textContent = 'Opening Google…';
      try { await cloudSignIn(); msg.textContent = ''; if ($('#cloudBg').classList.contains('on')) showCloud(); }
      catch (e) { msg.textContent = e.message; }
    };
    $('#clCfg').onclick = e => { e.preventDefault(); showCloud('setup'); };
  } else if (!hasToken() || needTap) {
    box.innerHTML = `${close}<h2>Keep syncing</h2>
      <p class="hint">Signed in as <b>${esc(CL.acct.email)}</b>. Google asks PCAM to check in every hour and each time you open it — one tap and syncing carries on.</p>
      <div id="clOauth"><button class="oauth" id="clResume">${GBTN} Continue syncing</button></div>
      <div class="hint clErr" id="clMsg"></div>
      <div class="row" style="margin-top:14px"><button id="clOut">Sign out</button></div>`;
    $('#clResume').onclick = async () => { const msg = $('#clMsg'); msg.textContent = 'Asking Google…'; try { await resumeToken(); showCloud(); } catch (e) { msg.textContent = e.message; } };
    $('#clOut').onclick = () => { cloudSignOut(); showCloud(); };
  } else {
    const waiting = Object.values(assets).filter(a => a.file && !a.cloud && !a._upSkip).length;
    box.innerHTML = `${close}<h2>Your projects</h2>
      <div class="hint">Signed in as <b>${esc(CL.acct.email || '')}</b> · ${esc(deviceName())} · saved in Google Drive → PCAM</div>
      <div class="row" style="margin:10px 0"><label style="flex:1">This project<input id="clName" value="${esc(proj.name)}"></label></div>
      <div class="row"><button class="acc" id="clNew">＋ New project</button><button id="clSync">↻ Sync now</button></div>
      <div id="clList" class="hint">Loading…</div>
      <h3>Clips in your Drive</h3>
      <label class="chk"><input type="checkbox" id="clMedia" ${cloudMediaOn() ? 'checked' : ''}> Upload my clips so projects open with them on my other devices</label>
      <label class="chk"><input type="checkbox" id="clFull" ${fullQualityUp() ? 'checked' : ''}> Full quality (off = long clips go up as small 540p copies, using less Drive space and data)</label>
      <div class="usage"><div class="ubar"><i id="clUse" style="width:0"></i></div><span class="hint" id="clUseTxt">Checking your Drive space…</span></div>
      <div class="hint">${waiting ? `${waiting} clip${waiting > 1 ? 's' : ''} waiting to upload — keep PCAM open.` : 'All clips are uploaded.'}</div>
      <div class="row" style="margin-top:8px"><button class="small" id="clFree" title="Removes the Drive clips of projects you haven't opened for 2 weeks">Free up space</button></div>
      <div class="row" style="margin-top:14px"><button id="clOut">Sign out</button></div>`;
    $('#clName').onchange = e => { proj.name = e.target.value.trim() || 'My video'; saveProj(); proj.dirty = true; pushProject(); };
    $('#clName').onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); };
    $('#clNew').onclick = () => { closeCloud(); newProject(); };
    $('#clSync').onclick = async () => { await pushProject(); await checkRemote(true); fetchCloudMedia(); pumpUploads(); showCloud(); };
    $('#clMedia').onchange = e => { localStorage.setItem('pcam.cloudMedia', e.target.checked ? '1' : '0'); if (e.target.checked) { Object.values(assets).forEach(queueUpload); pumpUploads(); } };
    $('#clFull').onchange = e => localStorage.setItem('pcam.fullUp', e.target.checked ? '1' : '0');
    $('#clOut').onclick = () => { cloudSignOut(); showCloud(); };
    $('#clFree').onclick = async () => { if (!confirm('Remove the Drive clips of projects you haven\'t opened for 2 weeks?\n\nThe projects stay, and the clips stay on the devices that have them.')) return; status(await freeCloudSpace().catch(e => 'Cloud: ' + e.message)); showCloud(); };
    usageCache.t = 0;
    Promise.all([driveQuota(), pcamUsage()]).then(([s, u]) => {
      const el = $('#clUseTxt'); if (!el) return;
      const lim = +s.limit || 0, used = +s.usage || 0, pct = lim ? Math.min(100, used / lim * 100) : 0;
      $('#clUse').style.width = pct + '%'; $('#clUse').classList.toggle('full', pct > 90);
      el.textContent = `PCAM uses ${fmtMB(u)} · ${lim ? `${fmtMB(Math.max(0, lim - used))} free of ${fmtMB(lim)} in your Google Drive` : 'unlimited Drive space'}`;
    }).catch(() => { const el = $('#clUseTxt'); if (el) el.textContent = ''; });
    listProjects().then(list => {
      const el = $('#clList'); if (!el) return;
      if (!list.length) { el.textContent = 'No projects in your Drive yet — this one will be saved automatically.'; return; }
      el.innerHTML = list.map(p => `<div class="clp${p.id === proj.id ? ' on' : ''}" data-id="${p.id}"><div class="clpt"><b>${esc(p.name || 'Untitled')}</b><span>${esc(p.device || '')} · ${ago(Date.parse(p.updated_at))}</span></div>${p.id === proj.id ? '<span class="hint">open</span>' : '<button class="small" data-open>Open</button>'}<button class="small dots" data-del title="Delete project">🗑</button></div>`).join('');
      el.querySelectorAll('.clp').forEach(r => {
        const id = r.dataset.id, o = r.querySelector('[data-open]');
        if (o) o.onclick = () => { closeCloud(); openProject(id).catch(e => status('Cloud: ' + e.message)); };
        r.querySelector('[data-del]').onclick = async () => { if (!confirm('Delete this project from your Drive? Its uploaded clips are removed too (files on your devices stay).')) return; await deleteProject(id).catch(e => status('Cloud: ' + e.message)); showCloud(); };
      });
    }).catch(e => { const el = $('#clList'); if (el) el.textContent = 'Could not load projects: ' + e.message; });
  }
  const x = $('#clX'); if (x) x.onclick = closeCloud;
}
const closeCloud = () => $('#cloudBg').classList.remove('on');
$('#cloudBg').addEventListener('pointerdown', e => { if (e.target.id === 'cloudBg') closeCloud(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#cloudBg').classList.contains('on')) { e.stopImmediatePropagation(); closeCloud(); } }, true);
$('#bCloud').onclick = async () => {
  if (needGesture) { needGesture = false; const v = copyEl(); const p = v.play(); if (p && p.catch) p.catch(() => { }); v.pause(); pumpUploads(); return; }
  if (signedIn() && (!hasToken() || needTap)) { try { await resumeToken(); status('Syncing with your Google Drive.'); return; } catch (e) { /* show the panel with the reason */ } }
  showCloud();
};
CMDS.unshift(
  [/^(sign in|log in|login|account|sync|cloud|my projects|projects|google drive|drive)$/, () => { showCloud(); return 'Opened your account.'; }],
  [/^new project$/, () => { newProject(); return 'New project.'; }],
);

/* ---------------- start ---------------- */
// old Supabase sign-ins from earlier versions are gone
['pcam.sbSess', 'pcam.sbUrl', 'pcam.sbKey', 'pcam.oauth'].forEach(k => localStorage.removeItem(k));
cloudBtn();
if (cloudReady()) setTimeout(() => loadGIS().catch(() => { }), 1200);   // ready before anyone taps ☁
if (signedIn()) setTimeout(() => {
  if (!hasToken()) { needTap = true; cloudBtn(); return; }
  if (proj.id) checkRemote(true).then(() => fetchCloudMedia());
  else if (S.clips.length || S.texts.length) { proj.id = newId(); saveProj(); pushProject(); }
  else listProjects().then(l => { if (l.length) showCloud(); }).catch(() => { });
  Object.values(assets).forEach(queueUpload);
}, 1500);
