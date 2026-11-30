/* Push Notifications Client — Loker Jabodetabek (Tahap 15).
   Handles VAPID subscription, permission UI, server registration.
   Works with bot/push_server.py and bot/webpush_vapid.py. */

(function () {
  'use strict';

  var VAPID_PUBLIC_KEY = null; // Injected via template
  var SUBSCRIPTION_ENDPOINT = '/api/push/subscribe';
  var UNSUBSCRIBE_ENDPOINT = '/api/push/unsubscribe';
  var PERMISSION_KEY = 'loker_push_permission';
  var SUBSCRIPTION_KEY = 'loker_push_subscription';
  var MOUNT_POINT = null;

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
    var rawData = window.atob(base64);
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  function getStoredSubscription() {
    try {
      var stored = localStorage.getItem(SUBSCRIPTION_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch (e) {
      return null;
    }
  }

  function storeSubscription(sub) {
    try {
      localStorage.setItem(SUBSCRIPTION_KEY, JSON.stringify(sub));
    } catch (e) {}
  }

  function clearStoredSubscription() {
    try {
      localStorage.removeItem(SUBSCRIPTION_KEY);
    } catch (e) {}
  }

  function getPermissionState() {
    try {
      return localStorage.getItem(PERMISSION_KEY) || 'default';
    } catch (e) {
      return 'default';
    }
  }

  function setPermissionState(state) {
    try {
      localStorage.setItem(PERMISSION_KEY, state);
    } catch (e) {}
  }

  async function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return null;
    var reg = await navigator.serviceWorker.ready;
    return reg;
  }

  async function subscribeUser(reg) {
    if (!VAPID_PUBLIC_KEY) {
      console.warn('[Push] VAPID public key not set');
      return null;
    }
    try {
      var subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
      var subJson = subscription.toJSON();
      // Send to server
      var resp = await fetch(SUBSCRIPTION_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subJson),
        credentials: 'same-origin',
      });
      if (resp.ok) {
        storeSubscription(subJson);
        setPermissionState('granted');
        return subJson;
      } else {
        console.warn('[Push] Server registration failed:', resp.status);
        return null;
      }
    } catch (err) {
      console.warn('[Push] Subscribe failed:', err);
      return null;
    }
  }

  async function unsubscribeUser(reg) {
    try {
      var subscription = await reg.pushManager.getSubscription();
      if (subscription) {
        var subJson = subscription.toJSON();
        await fetch(UNSUBSCRIBE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: subJson.endpoint }),
          credentials: 'same-origin',
        });
        await subscription.unsubscribe();
      }
      clearStoredSubscription();
      setPermissionState('default');
      return true;
    } catch (err) {
      console.warn('[Push] Unsubscribe failed:', err);
      return false;
    }
  }

  function createPermissionBanner() {
    if (MOUNT_POINT) return;

    var header = document.querySelector('header');
    var footer = document.querySelector('.site-footer, footer');
    var target = footer || header;
    if (!target) return;

    MOUNT_POINT = document.createElement('div');
    MOUNT_POINT.id = 'push-permission-banner';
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
      'align-items: flex-start',
      'justify-content: space-between',
      'gap: 12px',
      'flex-wrap: wrap',
      'animation: slideUp 0.3s ease-out',
    ].join(';');

    if (!document.getElementById('push-permission-style')) {
      var style = document.createElement('style');
      style.id = 'push-permission-style';
      style.textContent = '@keyframes slideUp { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: none; } }';
      document.head.appendChild(style);
    }

    var content = document.createElement('div');
    content.style.cssText = 'flex: 1; min-width: 200px;';
    content.innerHTML = [
      '<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">',
      '  <span style="width: 28px; height: 28px; border-radius: 50%; background: #f0f9f5; display: flex; align-items: center; justify-content: center; color: #006948; font-size: 14px;">🔔</span>',
      '  <strong style="font-family: \'Plus Jakarta Sans\', sans-serif; font-size: 15px; color: #131b2e;">Aktifkan Notifikasi Lowongan</strong>',
      '</div>',
      '<span style="font-size: 13px; color: #3d4a42; display: block;">Dapatkan notifikasi real-time saat lowongan baru dipublikasikan. Bisa dimatikan kapan saja.</span>',
    ].join('');

    var actions = document.createElement('div');
    actions.style.cssText = 'display: flex; gap: 8px; flex-shrink: 0; margin-top: 8px;';

    var allowBtn = document.createElement('button');
    allowBtn.type = 'button';
    allowBtn.textContent = 'Aktifkan';
    allowBtn.style.cssText = [
      'padding: 10px 20px',
      'background: linear-gradient(135deg, #087f5b, #066a4c)',
      'color: #fff',
      'border: 0',
      'border-radius: 10px',
      'font: 700 13px/1 \'Plus Jakarta Sans\', sans-serif',
      'cursor: pointer',
      'min-height: 40px',
    ].join(';');
    allowBtn.addEventListener('click', handleAllowClick);

    var denyBtn = document.createElement('button');
    denyBtn.type = 'button';
    denyBtn.textContent = 'Tidak';
    denyBtn.style.cssText = [
      'padding: 10px 16px',
      'background: transparent',
      'color: #3d4a42',
      'border: 1px solid rgba(188,202,192,.45)',
      'border-radius: 10px',
      'font: 600 13px/1 \'Inter\', sans-serif',
      'cursor: pointer',
      'min-height: 40px',
    ].join(';');
    denyBtn.addEventListener('click', handleDenyClick);

    actions.appendChild(allowBtn);
    actions.appendChild(denyBtn);
    MOUNT_POINT.appendChild(content);
    MOUNT_POINT.appendChild(actions);

    if (footer) {
      footer.parentNode.insertBefore(MOUNT_POINT, footer);
    } else if (header) {
      header.parentNode.insertBefore(MOUNT_POINT, header.nextSibling);
    }
  }

  function removePermissionBanner() {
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

  async function handleAllowClick() {
    var permission = await Notification.requestPermission();
    if (permission === 'granted') {
      var reg = await registerServiceWorker();
      if (reg) {
        await subscribeUser(reg);
      }
    }
    setPermissionState(permission);
    removePermissionBanner();
  }

  function handleDenyClick() {
    setPermissionState('denied');
    removePermissionBanner();
  }

  async function init() {
    // Check if VAPID key is available (injected via template)
    var keyEl = document.getElementById('vapid-public-key');
    if (keyEl) {
      VAPID_PUBLIC_KEY = keyEl.textContent.trim();
    }

    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      console.log('[Push] Not supported');
      return;
    }

    var currentPermission = Notification.permission;
    var storedPermission = getPermissionState();

    // Sync permission state
    if (currentPermission !== storedPermission) {
      setPermissionState(currentPermission);
    }

    // Already granted and subscribed
    if (currentPermission === 'granted') {
      var existingSub = getStoredSubscription();
      if (!existingSub) {
        var reg = await registerServiceWorker();
        if (reg) await subscribeUser(reg);
      }
      return;
    }

    // Denied or default but user previously denied
    if (currentPermission === 'denied' || storedPermission === 'denied') {
      return;
    }

    // Default - show permission banner after delay
    setTimeout(function () {
      if (Notification.permission === 'default' && getPermissionState() !== 'denied') {
        createPermissionBanner();
      }
    }, 45000); // 45 seconds after load
  }

  // Expose API
  window.LokerPush = {
    subscribe: async function () {
      var reg = await registerServiceWorker();
      return reg ? subscribeUser(reg) : null;
    },
    unsubscribe: async function () {
      var reg = await registerServiceWorker();
      return reg ? unsubscribeUser(reg) : false;
    },
    getPermission: function () {
      return Notification.permission;
    },
    isSubscribed: function () {
      return !!getStoredSubscription();
    },
    setVapidKey: function (key) {
      VAPID_PUBLIC_KEY = key;
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();