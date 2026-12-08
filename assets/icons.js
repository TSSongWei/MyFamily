/* 家序 — 轻量图标集（无外部依赖） */
(function () {
  'use strict';

  const P = {
    home: '<path d="m3 10.6 9-7.2 9 7.2"/><path d="M5 9.7V20a1 1 0 0 0 1 1h4v-6.2h4V21h4a1 1 0 0 0 1-1V9.7"/>',
    library: '<path d="M4 19.5V6a2 2 0 0 1 2-2h2.8v17.5H6a2 2 0 0 1-2-2Z"/><path d="M8.8 4h3.4v17.5H8.8"/><path d="M12.2 5.2 18 4l2.8 15.2-6 1.2"/>',
    sprout: '<path d="M12 21v-8"/><path d="M12 13c0-3.3-2.6-6-6-6H4c0 3.3 2.6 6 6 6h2Z"/><path d="M12 10c0-3.9 3.1-7 7-7h1c0 3.9-3.1 7-7 7h-1Z"/>',
    users: '<path d="M16 21v-1.8a4.2 4.2 0 0 0-4.2-4.2H6.2A4.2 4.2 0 0 0 2 19.2V21"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-1.8a4.2 4.2 0 0 0-3.1-4.1"/><path d="M16.2 3.2a4 4 0 0 1 0 7.6"/>',
    'spark-index': '<path d="M5 4h11a2 2 0 0 1 2 2v12.5"/><path d="M18 18.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z"/><path d="M8 8h6M8 12h4"/><path d="M20 3.5v3M18.5 5h3"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-left': '<path d="m15 18-6-6 6-6"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    'arrow-up-right': '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
    bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.7a4 4 0 0 1 8 0v2.8"/><path d="M12 14.5v2.3"/>',
    unlock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.7a4 4 0 0 1 7.5-1.9"/><path d="M12 14.5v2.3"/>',
    download: '<path d="M12 3v12"/><path d="m7 11 5 5 5-5"/><path d="M4.5 21h15"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.3l3.5 2"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5v-2a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    external: '<path d="M14 4h6v6"/><path d="m20 4-9 9"/><path d="M19 14v5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 19V7a1.5 1.5 0 0 1 1.5-1.5H10"/>',
    check: '<path d="m5 12.5 4.2 4.2L19 6.8"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.7 2.7L16.5 9"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".9"/><circle cx="4.5" cy="12" r=".9"/><circle cx="4.5" cy="18" r=".9"/>',
    play: '<path d="M8 5.6v12.8a.8.8 0 0 0 1.2.7l10.2-6.4a.8.8 0 0 0 0-1.4L9.2 4.9a.8.8 0 0 0-1.2.7Z"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m5.5 18 5-5 3.3 3.2 2.4-2.3 3.3 3.1"/>',
    video: '<rect x="3.5" y="6" width="12.5" height="12" rx="3"/><path d="m16 10.3 4.4-2.5v8.4L16 13.7"/>',
    file: '<path d="M6 3.5h7l5 5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M13 3.5v5h5M8.5 13h6M8.5 16.5h4"/>',
    shield: '<path d="M12 3 5 6v5.4c0 4.3 2.9 7.6 7 9.6 4.1-2 7-5.3 7-9.6V6l-7-3Z"/><path d="m9 12 2 2 4-4"/>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4-1.3A4 4 0 0 1 18 18.5H7Z"/>',
    key: '<circle cx="8" cy="15.5" r="4.5"/><path d="m11.3 12.2 8.2-8.2M17 6l2.5 2.5M14.5 8.5 17 11"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 13h9.4l.8-13"/><path d="M10 11v5M14 11v5"/>',
    edit: '<path d="m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5 4 16.5Z"/><path d="m13.5 7 3.5 3.5"/>',
    share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.5M8.2 13.2l7.6 4.5"/>',
    folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H10l2 2.2h6.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-10Z"/>',
    'id-card': '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.5" cy="11" r="2"/><path d="M5.8 16c.5-1.5 1.5-2.2 2.7-2.2s2.2.7 2.7 2.2M14 10h4M14 13.5h3"/>',
    heart: '<path d="M20.8 5.8a5 5 0 0 0-7.1 0L12 7.5l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21l8.8-8.1a5 5 0 0 0 0-7.1Z"/><path d="M7 12h3l1.3-2.5L13 14l1.4-2H17"/>',
    graduation: '<path d="m2.5 9 9.5-5 9.5 5-9.5 5-9.5-5Z"/><path d="M6.5 11v5c0 1.7 2.5 3 5.5 3s5.5-1.3 5.5-3v-5"/><path d="M21.5 9v5"/>',
    wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M16 13.5h3.5"/><circle cx="16.2" cy="13.5" r=".3"/>',
    briefcase: '<rect x="3" y="7.5" width="18" height="12" rx="2.5"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3 12.5h18M10 12.5v2h4v-2"/>',
    house: '<path d="m3 10.5 9-7 9 7"/><path d="M5 9.5V20h14V9.5"/><path d="M9.5 20v-5.5h5V20"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    alert: '<path d="M10.3 4.1 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 4.1a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 16.5h.01"/>',
    'lock-keyhole': '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M10.3 15.5h3.4"/>',
    'upload-cloud': '<path d="M6.5 17.5a4 4 0 0 1-.7-7.9 6 6 0 0 1 11.3-1.4 3.8 3.8 0 0 1 1 7.5"/><path d="M12 12v8M8.8 15.2 12 12l3.2 3.2"/>',
    'file-text': '<path d="M6 3.5h7l5 5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M13 3.5v5h5M8.5 12h6M8.5 15.5h6M8.5 19h4"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>',
    logout: '<path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10"/><path d="M14 8l4 4-4 4M18 12H9"/>',
    'sort-desc': '<path d="M8 5h12M8 12h9M8 19h6"/><path d="M3 9v10M1 17l2 2 2-2"/>',
    family: '<circle cx="12" cy="7" r="3"/><circle cx="5" cy="10" r="2"/><circle cx="19" cy="10" r="2"/><path d="M7 21v-2a5 5 0 0 1 10 0v2M1.5 20v-1a3.5 3.5 0 0 1 5-3.1M22.5 20v-1a3.5 3.5 0 0 0-5-3.1"/>',
    note: '<path d="M6 3.5h8.5L19 8v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8h4.5"/><path d="M8.5 12.5h7M8.5 16h4.5"/>',
    pin: '<path d="M14.1 3.6 20.4 9.9l-1.9 1.9-.9-.4-3.2 3.2.6 3-1.5 1.5-3-3-3.9 3.9-1.3-1.3 3.9-3.9-3-3 1.5-1.5 3 .6 3.2-3.2-.4-.9 1.8-1.8Z"/>',
    cpu: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/><rect x="9.8" y="9.8" width="4.4" height="4.4" rx="1"/><path d="M9.5 3.2v3.3M14.5 3.2v3.3M9.5 17.5v3.3M14.5 17.5v3.3M3.2 9.5h3.3M3.2 14.5h3.3M17.5 9.5h3.3M17.5 14.5h3.3"/>',
    tv: '<rect x="2.6" y="4.4" width="18.8" height="12.6" rx="2.6"/><path d="M8 20.4h8M12 17v3.4"/>',
    wind: '<path d="M3 8.2h10.5a2.9 2.9 0 1 0-2.9-2.9"/><path d="M3 12h14.5a2.9 2.9 0 1 1-2.9 2.9"/><path d="M3 15.8h7.5"/>',
    hanger: '<path d="M12 7.2a2.3 2.3 0 1 1 2.3 2.3c-.95 0-2.3.8-2.3 2.3"/><path d="m12 11.8-8.1 5.3c-.75.5-.4 1.4.5 1.4h15.2c.9 0 1.25-.9.5-1.4L12 11.8Z"/>',
    camera: '<path d="M3.4 8.6a2 2 0 0 1 2-2h2.2L9 4.4h6l1.4 2.2h2.2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5.4a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.4" r="3.2"/>',
    bulb: '<path d="M12 3.2a6.1 6.1 0 0 0-3.5 11.1c.5.4.8 1 .85 1.6l.05.5h5.2l.05-.5c.05-.6.35-1.2.85-1.6A6.1 6.1 0 0 0 12 3.2Z"/><path d="M9.9 19.4h4.2M10.6 21.4h2.8"/>',
    lamp: '<path d="M12 4.1 5.4 11.2h13.2Z"/><path d="M12 11.2v7.2M8.6 20.6h6.8"/>',
    'arrow-left': '<path d="M14.2 5.6 7.8 12l6.4 6.4"/><path d="M7.8 12h9.4"/>',
    'arrow-right': '<path d="M9.8 5.6 16.2 12l-6.4 6.4"/><path d="M16.2 12H6.8"/>',
    'arrow-up-right': '<path d="M7.2 16.8 16.6 7.4M9.4 7.4h7.2v7.2"/>',
    upload: '<path d="M12 16.6V5.2"/><path d="M7.6 9.6 12 5.2l4.4 4.4"/><path d="M4.8 17.4v1.6a1.6 1.6 0 0 0 1.6 1.6h11.2a1.6 1.6 0 0 0 1.6-1.6v-1.6"/>'
  };

  const FALLBACK = '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>';

  window.icon = function icon(name, size, className) {
    const s = size || 20;
    return '<svg class="icon' + (className ? ' ' + className : '') + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (P[name] || FALLBACK) + '</svg>';
  };

  window.hydrateIcons = function hydrateIcons(scope) {
    (scope || document).querySelectorAll('[data-icon]').forEach(function (el) {
      if (el.dataset.iconReady === '1') return;
      el.innerHTML = window.icon(el.dataset.icon, Number(el.dataset.iconSize) || 19);
      el.dataset.iconReady = '1';
      el.classList.add('icon-wrap');
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { window.hydrateIcons(); });
  } else {
    window.hydrateIcons();
  }
})();
