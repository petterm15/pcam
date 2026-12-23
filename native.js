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
      el.textContent = `📱 Your library has ${r.videos} video${r.videos === 1 ? '' : 's'} and ${r.photos - r.screenshots} photo${r.photos - r.screenshots === 1 ? '' : 's'} from these dates${r.screenshots ? ` (+${r.screenshots} screenshots, skipped)` : ''}${photoAccess === 'limited' ? ' — only the ones you shared with PCAM' : ''}. Searching them automatically comes in the next update — for now tap 📷 and pick them.`;
    } catch (e) { console.warn(e); el.textContent = ''; }
  };
  const _showAuto = showAuto;
  showAuto = function () { const r = _showAuto.apply(this, arguments); libLine(); ['#auFrom', '#auTo'].forEach(s => $(s) && $(s).addEventListener('change', libLine)); $('#autoBox').querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => setTimeout(libLine, 0))); return r; };
}
