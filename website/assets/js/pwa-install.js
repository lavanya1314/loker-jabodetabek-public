/* PWA Install Prompt — Loker Jabodetabek (Tahap 15).
   Handles beforeinstallprompt, shows custom install button, tracks install state.
   Respects user dismissal, doesn't nag. Stores dismissed state in localStorage. */

(function () {
  'use strict';

  var STORAGE_KEY = 'loker_pwa_install_dismissed';
  var DEFERRED_PROMPT = null;
  var IS_INSTALLED = false;
  var MOUNT_POINT = null;

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches ||
           window.navigator.standalone === true ||
           document.referrer.includes('android-app://');
  }

  function wasDismissed() {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function markDismissed() {
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch (e) {}
  }

  function createInstallButton() {
    if (MOUNT_POINT) return;

    // Find a good place to mount: after header or in footer
    var header = document.querySelector('header');
    var footer = document.querySelector('.site-footer, footer');
    var target = footer || header;

    if (!target) return;

    MOUNT_POINT = document.createElement('div');
    MOUNT_POINT.id = 'pwa-install-banner';
    MOUNT_POINT.style.cssText = [
      'position: fixed',
      'left: 16px',
      'right: 16px',
      'bottom: 16px',
      'z-index: 1000',
      'background: #fff',
      'border: 1px solid rgba(188,202,192,.45)',
      'border-radius: 16px',
      'box-shadow: 0 8px 24px rgba(15,31,26,.12)',
      'padding: 16px',
      'display: flex',
      'align-items: center',
      'justify-content: space-between',
      'gap: 12px',
      'flex-wrap: wrap',
      'animation: slideUp 0.3s ease-out',
    ].join(';');

    // Add keyframes if not exists
    if (!document.getElementById('pwa-install-style')) {
      var style = document.createElement('style');
      style.id = 'pwa-install-style';
      style.textContent = '@keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: none; } }';
      document.head.appendChild(style);
    }

    var text = document.createElement('div');
    text.style.cssText = 'flex: 1; min-width: 200px;';
    text.innerHTML = [
      '<strong style="font-family: \'Plus Jakarta Sans\', sans-serif; font-size: 15px; color: #131b2e; display: block; margin-bottom: 4px;">Pasang Aplikasi Loker Jabodetabek</strong>',
      '<span style="font-size: 13px; color: #3d4a42;">Akses cepat offline, notifikasi lowongan baru, dan pengalaman seperti aplikasi asli.</span>',
    ].join('');

    var actions = document.createElement('div');
    actions.style.cssText = 'display: flex; gap: 8px; flex-shrink: 0;';

    var installBtn = document.createElement('button');
    installBtn.type = 'button';
    installBtn.textContent = 'Pasang';
    installBtn.style.cssText = [
      'padding: 10px 20px',
      'background: linear-gradient(135deg, #087f5b, #066a4c)',
      'color: #fff',
      'border: 0',
      'border-radius: 10px',
      'font: 700 13px/1 \'Plus Jakarta Sans\', sans-serif',
      'cursor: pointer',
      'min-height: 40px',
    ].join(';');
    installBtn.addEventListener('click', handleInstallClick);

    var dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.textContent = 'Nanti';
    dismissBtn.style.cssText = [
      'padding: 10px 16px',
      'background: transparent',
      'color: #006948',
      'border: 1px solid #006948',
      'border-radius: 10px',
      'font: 600 13px/1 \'Inter\', sans-serif',
      'cursor: pointer',
      'min-height: 40px',
    ].join(';');
    dismissBtn.addEventListener('click', handleDismiss);

    actions.appendChild(installBtn);
    actions.appendChild(dismissBtn);
    MOUNT_POINT.appendChild(text);
    MOUNT_POINT.appendChild(actions);

    // Insert before footer or after header
    if (footer) {
      footer.parentNode.insertBefore(MOUNT_POINT, footer);
    } else if (header) {
      header.parentNode.insertBefore(MOUNT_POINT, header.nextSibling);
    }
  }

  function removeInstallButton() {
    if (MOUNT_POINT && MOUNT_POINT.parentNode) {
      MOUNT_POINT.style.animation = 'slideUp 0.2s ease-in reverse';
      setTimeout(function () {
        if (MOUNT_POINT && MOUNT_POINT.parentNode) {
          MOUNT_POINT.parentNode.removeChild(MOUNT_POINT);
        }
        MOUNT_POINT = null;
      }, 200);
    }
  }

  function handleInstallClick() {
    if (!DEFERRED_PROMPT) return;
    DEFERRED_PROMPT.prompt();
    DEFERRED_PROMPT.userChoice.then(function (choice) {
      if (choice.outcome === 'accepted') {
        console.log('[PWA] User accepted install');
        IS_INSTALLED = true;
        removeInstallButton();
      } else {
        console.log('[PWA] User dismissed install');
        markDismissed();
        removeInstallButton();
      }
      DEFERRED_PROMPT = null;
    });
  }

  function handleDismiss() {
    markDismissed();
    removeInstallButton();
  }

  function init() {
    if (isStandalone()) {
      IS_INSTALLED = true;
      return;
    }
    if (wasDismissed()) return;

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      DEFERRED_PROMPT = e;
      // Show install button after a short delay (let user explore first)
      setTimeout(function () {
        if (!IS_INSTALLED && !wasDismissed() && DEFERRED_PROMPT) {
          createInstallButton();
        }
      }, 30000); // 30 seconds
    });

    window.addEventListener('appinstalled', function () {
      console.log('[PWA] App installed');
      IS_INSTALLED = true;
      removeInstallButton();
    });

    // Also check on load if already installed
    if (isStandalone()) {
      IS_INSTALLED = true;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Expose for debugging
  window.LokerPWAInstall = {
    show: createInstallButton,
    hide: removeInstallButton,
    isInstalled: function () { return IS_INSTALLED; },
  };
})();