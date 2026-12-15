/* E-TekTok "Als App installieren"
 * Android / Chrome / Edge: ein Klick (beforeinstallprompt). iPhone/iPad: kurze Anleitung (Apple erlaubt keinen Knopf).
 * Der Button (.inst in index.html) wird nur gezeigt, wenn Installieren möglich ist und die App nicht schon installiert läuft. */
(function () {
  'use strict';
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /android/i.test(ua);
  const framed = (() => { try { return window.top !== window; } catch (e) { return true; } })();
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let deferred = null;
  const upd = () => document.body.classList.toggle('can-install', !framed && !standalone() && (!!deferred || ios || android));

  if ('serviceWorker' in navigator && !framed && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('[PWA] SW', e)));
  }
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; upd(); });
  window.addEventListener('appinstalled', () => { deferred = null; upd(); toast('Installiert! Du findest E-TekTok jetzt bei deinen Apps.'); });
  matchMedia('(display-mode: standalone)').addEventListener && matchMedia('(display-mode: standalone)').addEventListener('change', upd);
  upd();

  function toast(t) { const x = document.getElementById('toast'); if (!x) return; x.textContent = t; x.classList.add('on'); setTimeout(() => x.classList.remove('on'), 2200); }

  const SHARE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#0a84ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>';
  const PLUS = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
  const DOTS = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';

  function guide(steps, title) {
    if (!document.getElementById('pwa-css')) {
      const st = document.createElement('style'); st.id = 'pwa-css';
      st.textContent = `.pwa-o{position:fixed;inset:0;z-index:120;background:#000b;display:flex;align-items:flex-end;justify-content:center;font:16px/1.4 system-ui,sans-serif}
      .pwa-c{width:100%;max-width:460px;background:#151925;color:#e8eaf0;border-radius:20px 20px 0 0;padding:22px 20px calc(20px + env(safe-area-inset-bottom))}
      .pwa-c h2{margin:0 0 14px;font-size:21px}.pwa-c ol{margin:0;padding:0;list-style:none;counter-reset:s}
      .pwa-c li{counter-increment:s;display:flex;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid #ffffff12}
      .pwa-c li::before{content:counter(s);flex:none;width:28px;height:28px;border-radius:50%;background:#ffd23f;color:#111;font-weight:800;display:grid;place-items:center}
      .pwa-c li svg{flex:none;vertical-align:middle}.pwa-c li b{white-space:nowrap}
      .pwa-c button{width:100%;margin-top:16px;padding:13px;border:0;border-radius:12px;background:#ffd23f;color:#111;font:800 16px system-ui,sans-serif;cursor:pointer}
      .pwa-arrow{position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:121;font-size:34px;animation:pwab 1s infinite alternate}
      @keyframes pwab{to{transform:translate(-50%,8px)}}`;
      document.head.appendChild(st);
    }
    const o = document.createElement('div'); o.className = 'pwa-o'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    o.innerHTML = `<div class="pwa-c"><h2>${title}</h2><ol>${steps.map(s => `<li><span>${s}</span></li>`).join('')}</ol><button type="button">Verstanden</button></div>`;
    const close = () => o.remove();
    o.querySelector('button').onclick = close; o.addEventListener('click', e => { if (e.target === o) close(); });
    document.body.appendChild(o); o.querySelector('button').focus();
  }

  async function install() {
    if (deferred) {
      deferred.prompt();
      try { const c = await deferred.userChoice; if (c && c.outcome === 'accepted') toast('Wird installiert …'); } catch (e) { }
      deferred = null; upd(); return;
    }
    if (ios) return guide([
      `Tippe unten (iPad: oben) auf <b>Teilen</b> ${SHARE}`,
      `Scroll runter und tipp auf <b>„Zum Home-Bildschirm“</b> ${PLUS}`,
      `Oben rechts <b>„Hinzufügen“</b>. Fertig, E-TekTok liegt jetzt bei deinen Apps.`
    ], 'Aufs iPhone holen');
    if (android) return guide([
      `Tippe oben rechts auf das Menü ${DOTS}`,
      `Wähle <b>„App installieren“</b> oder <b>„Zum Startbildschirm hinzufügen“</b>`,
      `Bestätigen. E-TekTok liegt jetzt bei deinen Apps.`
    ], 'Aufs Handy holen');
  }
  window.PWA = { install, canInstall: () => document.body.classList.contains('can-install') };
})();
