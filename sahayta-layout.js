/* =====================================================================
   SAHAYTA - one shared header + footer for every page
   Load AFTER sahayta-auth.js, at the end of <body>:
     <script src="sahayta-auth.js"></script>
     <script src="sahayta-layout.js"></script>
   It replaces each page's own <header> / <footer>, so the whole site looks and behaves the same.
   (Plain ASCII on purpose: no encoding problems on any server.)
   ===================================================================== */
(function () {
  'use strict';
  if (window.__sahaytaLayout) return;
  window.__sahaytaLayout = true;

  var HOME = 'crisis_dashboard_homepage.html';
  var NAV = [
    ['Dashboard', 'crisis_dashboard_homepage.html'],
    ['Crisis Map', 'live_crisis_intelligence_map.html'],
    ['Resources', 'resource_directory_locator.html'],
    ['Community', 'communication_verification_centre.html'],
    ['Preparedness', 'emergency_prepared_academy.html']
  ];
  var SOS_PAGE = 'sos_emergency_activation.html';

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function Auth() { return window.SahaytaAuth || null; }
  function user() { var a = Auth(); try { return a && a.isLoggedIn() ? a.getUser() : null; } catch (e) { return null; } }
  function pretty(n) {
    n = String(n || '').trim(); if (!n) return 'Account';
    if (n === n.toUpperCase() || n === n.toLowerCase()) n = n.toLowerCase().replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
    return n;
  }
  function initials(n) { var p = pretty(n).split(/\s+/).filter(Boolean); return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase(); }
  function first(n) { return pretty(n).split(/\s+/)[0]; }
  var here = (location.pathname.split('/').pop() || '').toLowerCase();
  if (!here || here === 'index.html') here = HOME;
  function current() { return (location.pathname.split('/').pop() || 'index.html') + location.search + location.hash; }
  function loginHref(mode) { return 'auth.html?' + (mode ? 'mode=' + mode + '&' : '') + 'next=' + encodeURIComponent(current()); }

  /* ---------- logo (shield + heartbeat) ---------- */
  function logo(size) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<defs><linearGradient id="shLg" x1="6" y1="3" x2="42" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#4299E1"/><stop offset="1" stop-color="#2C5282"/></linearGradient></defs>' +
      '<path d="M24 3 6 10v13c0 11.2 7.6 19.6 18 22 10.4-2.4 18-10.8 18-22V10L24 3z" fill="url(#shLg)"/>' +
      '<path d="M24 3 6 10v13c0 11.2 7.6 19.6 18 22V3z" fill="#fff" fill-opacity=".12"/>' +
      '<path d="M11.5 25.5h6.2l3.3-8.6 5.2 15.4 3.6-9.4h6.7" fill="none" stroke="#fff" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>';
  }
  var ICON = {
    chevron: '<svg width="14" height="14" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.3 7.3a1 1 0 011.4 0L10 10.6l3.3-3.3a1 1 0 111.4 1.4l-4 4a1 1 0 01-1.4 0l-4-4a1 1 0 010-1.4z" clip-rule="evenodd"/></svg>',
    logout: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>',
    shield: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V6l8-3z"/></svg>',
    phone: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z"/></svg>',
    burger: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    close: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };

  /* ---------- styles (same colours as the existing theme) ---------- */
  var CSS = [
    '.sh-header{position:sticky;top:0;z-index:1200;background:#fff;border-bottom:1px solid #E2E8F0;box-shadow:0 1px 3px rgba(15,23,42,.06),0 6px 14px -8px rgba(15,23,42,.10);font-family:inherit}',
    '.sh-wrap{max-width:80rem;margin:0 auto;padding:0 1rem;height:68px;display:flex;align-items:center;gap:16px}',
    '@media(min-width:640px){.sh-wrap{padding:0 1.5rem}}@media(min-width:1024px){.sh-wrap{padding:0 2rem}}',
    '.sh-brand{display:flex;align-items:center;gap:12px;text-decoration:none;flex-shrink:0}',
    '.sh-brand svg{display:block;filter:drop-shadow(0 2px 4px rgba(43,108,176,.28))}',
    '.sh-brand-text{display:flex;flex-direction:column;line-height:1.05}',
    '.sh-brand-name{font-size:1.35rem;font-weight:800;letter-spacing:-.015em;color:#1A202C}',
    '.sh-brand-tag{font-size:.62rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#2B6CB0;margin-top:4px}',
    '.sh-nav{display:flex;align-items:center;gap:2px;margin-left:auto}',
    '.sh-link{position:relative;padding:8px 12px;border-radius:8px;color:#4A5568;font-weight:500;font-size:.95rem;text-decoration:none;transition:color .15s,background .15s;white-space:nowrap}',
    '.sh-link:hover{color:#2B6CB0;background:#EBF8FF}',
    '.sh-link[aria-current=page]{color:#2B6CB0;font-weight:600}',
    '.sh-link[aria-current=page]::after{content:"";position:absolute;left:12px;right:12px;bottom:-15px;height:3px;border-radius:3px 3px 0 0;background:#2B6CB0}',
    '.sh-sos{display:inline-flex;align-items:center;gap:7px;margin-left:8px;padding:8px 16px;border-radius:999px;background:#DC2626;color:#fff!important;font-weight:700;font-size:.9rem;text-decoration:none;box-shadow:0 2px 8px rgba(220,38,38,.35);transition:background .15s,transform .15s}',
    '.sh-sos:hover{background:#B91C1C;transform:translateY(-1px)}',
    '.sh-sos[aria-current=page]{box-shadow:0 0 0 3px rgba(220,38,38,.25),0 2px 8px rgba(220,38,38,.35)}',
    '.sh-sos i{width:8px;height:8px;border-radius:50%;background:#fff;display:inline-block;animation:shPulse 1.8s infinite}',
    '@keyframes shPulse{0%{box-shadow:0 0 0 0 rgba(255,255,255,.7)}70%{box-shadow:0 0 0 7px rgba(255,255,255,0)}100%{box-shadow:0 0 0 0 rgba(255,255,255,0)}}',
    '.sh-actions{display:flex;align-items:center;gap:10px;margin-left:10px;padding-left:16px;border-left:1px solid #E2E8F0;height:34px}',
    '.sh-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:8px 16px;border-radius:10px;font:inherit;font-weight:600;font-size:.9rem;line-height:1.2;text-decoration:none;cursor:pointer;border:1px solid transparent;transition:background .15s,border-color .15s,color .15s;white-space:nowrap}',
    '.sh-btn-ghost{color:#2B6CB0;background:#fff;border-color:#BEE3F8}.sh-btn-ghost:hover{background:#EBF8FF;border-color:#90CDF4}',
    '.sh-btn-primary{color:#fff;background:#2B6CB0}.sh-btn-primary:hover{background:#2C5282}',
    '.sh-user{position:relative}',
    '.sh-user-btn{display:flex;align-items:center;gap:8px;padding:3px 10px 3px 3px;border:1px solid #E2E8F0;border-radius:999px;background:#fff;cursor:pointer;font:inherit;color:#1A202C;font-weight:600;font-size:.9rem;transition:border-color .15s,background .15s}',
    '.sh-user-btn:hover,.sh-user-btn[aria-expanded=true]{border-color:#90CDF4;background:#F7FAFC}',
    '.sh-user-btn svg{color:#718096;transition:transform .15s}.sh-user-btn[aria-expanded=true] svg{transform:rotate(180deg)}',
    '.sh-avatar{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#4299E1,#2C5282);color:#fff;font-weight:700;font-size:.78rem;letter-spacing:.02em;flex-shrink:0}',
    '.sh-avatar-lg{width:42px;height:42px;font-size:.95rem}',
    '.sh-menu{position:absolute;right:0;top:calc(100% + 12px);width:268px;background:#fff;border:1px solid #E2E8F0;border-radius:14px;box-shadow:0 16px 36px -10px rgba(15,23,42,.22),0 4px 10px rgba(15,23,42,.06);padding:8px;z-index:1300}',
    '.sh-menu[hidden]{display:none}',
    '.sh-menu-head{display:flex;align-items:center;gap:12px;padding:10px 10px 12px;border-bottom:1px solid #EDF2F7;margin-bottom:6px}',
    '.sh-menu-head strong{display:block;color:#1A202C;font-size:.95rem;line-height:1.25}',
    '.sh-menu-head small{display:block;color:#718096;font-size:.78rem;word-break:break-all;margin-top:2px}',
    '.sh-item{display:flex;align-items:center;gap:10px;width:100%;padding:10px;border:0;border-radius:8px;background:none;font:inherit;font-size:.9rem;color:#2D3748;text-align:left;text-decoration:none;cursor:pointer}',
    '.sh-item:hover{background:#EBF8FF;color:#2B6CB0}',
    '.sh-item.sh-danger{color:#C53030}.sh-item.sh-danger:hover{background:#FFF5F5;color:#C53030}',
    '.sh-burger{display:none;margin-left:auto;align-items:center;justify-content:center;width:42px;height:42px;border:1px solid #E2E8F0;border-radius:10px;background:#fff;color:#4A5568;cursor:pointer}',
    '.sh-burger:hover{color:#2B6CB0;border-color:#90CDF4}',
    '.sh-mobile{display:none;border-top:1px solid #E2E8F0;background:#fff;padding:12px 16px 18px}',
    '.sh-mobile.sh-open{display:block}',
    '.sh-mobile .sh-link{display:block;padding:12px;font-size:1rem}',
    '.sh-mobile .sh-link[aria-current=page]{background:#EBF8FF}.sh-mobile .sh-link[aria-current=page]::after{display:none}',
    '.sh-mobile .sh-sos{display:flex;justify-content:center;margin:10px 0 4px;padding:12px 16px}',
    '.sh-mobile-auth{margin-top:12px;padding-top:14px;border-top:1px solid #EDF2F7;display:grid;gap:10px}',
    '.sh-mobile-user{display:flex;align-items:center;gap:12px}',
    '.sh-mobile-user strong{display:block;color:#1A202C}.sh-mobile-user small{display:block;color:#718096;word-break:break-all}',
    '@media(max-width:959px){.sh-nav,.sh-actions{display:none}.sh-burger{display:inline-flex}}',
    '@media(min-width:960px){.sh-mobile{display:none!important}}',
    /* footer */
    '.sh-footer{background:#fff;border-top:1px solid #E2E8F0;margin-top:3rem;font-family:inherit;color:#4A5568}',
    '.sh-footer::before{content:"";display:block;height:3px;background:linear-gradient(90deg,#2B6CB0,#4299E1 60%,#DC2626)}',
    '.sh-foot{max-width:80rem;margin:0 auto;padding:2.5rem 1rem 1.5rem}',
    '@media(min-width:640px){.sh-foot{padding-left:1.5rem;padding-right:1.5rem}}@media(min-width:1024px){.sh-foot{padding-left:2rem;padding-right:2rem}}',
    '.sh-foot-grid{display:grid;grid-template-columns:1fr;gap:2rem}',
    '@media(min-width:768px){.sh-foot-grid{grid-template-columns:2fr 1fr 1fr}}',
    '.sh-foot-brand{display:flex;align-items:center;gap:12px;text-decoration:none;margin-bottom:14px}',
    '.sh-foot p{margin:0 0 14px;line-height:1.6;font-size:.92rem}',
    '.sh-foot h4{margin:0 0 14px;font-size:.78rem;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#1A202C}',
    '.sh-foot ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}',
    '.sh-foot a{color:#4A5568;text-decoration:none;font-size:.92rem;transition:color .15s}.sh-foot a:hover{color:#2B6CB0}',
    '.sh-foot .sh-foot-sos{color:#DC2626;font-weight:600}.sh-foot .sh-foot-sos:hover{color:#B91C1C}',
    '.sh-help{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:10px;background:#FFF5F5;border:1px solid #FED7D7;color:#C53030!important;font-weight:600;font-size:.88rem!important}',
    '.sh-help:hover{background:#FED7D7}',
    '.sh-foot-bottom{display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:space-between;margin-top:2rem;padding-top:1.25rem;border-top:1px solid #E2E8F0;font-size:.85rem}',
    '@media(min-width:768px){.sh-foot-bottom{flex-direction:row}}',
    '.sh-foot-bottom nav{display:flex;gap:1.5rem;flex-wrap:wrap;justify-content:center}.sh-foot-bottom a{font-size:.85rem}',
    /* dialog */
    '.sh-overlay{position:fixed;inset:0;z-index:2000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px}',
    '.sh-overlay[hidden]{display:none}',
    '.sh-dialog{background:#fff;border-radius:16px;width:100%;max-width:30rem;max-height:88vh;overflow:auto;box-shadow:0 24px 60px -12px rgba(15,23,42,.4);padding:22px 24px;font-family:inherit}',
    '.sh-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px}',
    '.sh-dialog h3{margin:0;font-size:1.2rem;font-weight:700;color:#1A202C}',
    '.sh-x{border:0;background:none;color:#718096;cursor:pointer;padding:6px;border-radius:8px;display:inline-flex}.sh-x:hover{background:#EDF2F7;color:#1A202C}',
    '.sh-dialog p{font-size:.9rem;line-height:1.6;color:#4A5568;margin:0 0 10px}',
    '.sh-dialog h4{margin:14px 0 4px;font-size:.92rem;font-weight:700;color:#1A202C}',
    '.sh-dialog ul{margin:0 0 12px;padding-left:20px;color:#4A5568;font-size:.9rem;line-height:1.6}',
    '.sh-grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:6px 0 14px}',
    '.sh-tel{display:block;text-align:center;border:1px solid #E2E8F0;border-radius:10px;padding:8px;text-decoration:none;color:#1A202C;font-size:.78rem}.sh-tel b{display:block;font-size:1.05rem}.sh-tel:hover{border-color:#90CDF4;background:#EBF8FF}',
    '.sh-cta{display:block;text-align:center;padding:12px 16px;border-radius:10px;background:#2B6CB0;color:#fff!important;font-weight:600;text-decoration:none;margin-top:6px}.sh-cta:hover{background:#2C5282}',
    'body.sh-lock{overflow:hidden}',
    'body.sh-has-map .flex.h-screen{height:calc(100vh - 68px)}'
  ].join('\n');

  /* ---------- pop-up documents (Volunteer / Privacy / Terms / Contact) ---------- */
  var P = function (t) { return '<p>' + t + '</p>'; };
  var H = function (t) { return '<h4>' + t + '</h4>'; };
  var TEAM = window.SAHAYTA_CONTACT || {};
  var DOCS = {
    volunteer: { title: 'Volunteer with Sahayta', html:
      P('Volunteers make Sahayta useful in the first minutes of a crisis. You can help by:') +
      '<ul><li>Verifying reports in the Community Verification Center</li><li>Keeping your own emergency contacts up to date and encouraging family and neighbours to do the same</li><li>Joining the offline emergency chat when people nearby need help</li></ul>' +
      '<a class="sh-cta" href="communication_verification_centre.html">Open Verification Center</a>' },
    'privacy-policy': { title: 'Privacy Policy', html:
      P('A plain-language summary of how this site handles your information.') +
      H('Stored on your device') + P('Your emergency contacts, your phone number if you entered one, your login, and - only if the server was unreachable - your last unsent SOS (kept for up to 2 hours so it can be delivered later).') +
      H('Sent when you trigger an SOS') + P('Your location (GPS, a place you entered, or the New Delhi default if GPS is unavailable), your description, the contacts you selected, your phone number and name, the time, and any photo or voice note you attached. This goes to the Sahayta server so responders can see it.') +
      H('Your account') + P('Your name and email are stored on the Sahayta server. Passwords are stored only as a one-way hash.') +
      H('Other services') + P('OpenStreetMap is asked for a street address for your coordinates. Google Maps links open on request. SMS and WhatsApp are used only when you tap those buttons, or automatically if the site operator has enabled an SMS provider.') +
      P('<em>This is a summary of how the site works, not legal advice. Have it reviewed before a public launch.</em>') },
    'terms-of-service': { title: 'Terms of Service', html:
      H('1. Not a replacement for emergency services') + P('Sahayta helps you alert contacts and responders. In immediate danger, call 112 first.') +
      H('2. No guarantee of delivery') + P('Alerts depend on your network, GPS and the apps you use. If GPS is unavailable the site shows an approximate default location (New Delhi) - check it before relying on it.') +
      H('3. Use responsibly') + P('Do not send false alerts or use Sahayta to harass anyone. Only add contacts who agree to be contacted in an emergency.') +
      H('4. Changes') + P('These terms may change as the platform grows; the latest version is always shown here.') },
    contact: { title: 'Contact', html:
      P('For emergencies, do not wait for us - call a helpline directly:') +
      '<div class="sh-grid2">' + [['112', 'All emergencies'], ['100', 'Police'], ['101', 'Fire'], ['102', 'Ambulance'], ['108', 'Emergency ambulance'], ['1091', 'Women helpline']]
        .map(function (x) { return '<a class="sh-tel" href="tel:' + x[0] + '"><b>' + x[0] + '</b>' + x[1] + '</a>'; }).join('') + '</div>' +
      (TEAM.email ? '<a class="sh-cta" href="mailto:' + esc(TEAM.email) + '">Email the Sahayta team</a>' : '') +
      (TEAM.whatsapp ? '<a class="sh-cta" style="background:#059669" target="_blank" rel="noopener" href="https://wa.me/' + esc(String(TEAM.whatsapp).replace(/\D/g, '')) + '">WhatsApp the team</a>' : '') }
  };

  /* ---------- markup ---------- */
  function navLinks() {
    return NAV.map(function (n) { return '<a class="sh-link" href="' + n[1] + '"' + (here === n[1] ? ' aria-current="page"' : '') + '>' + n[0] + '</a>'; }).join('');
  }
  function sosLink() { return '<a class="sh-sos" href="' + SOS_PAGE + '"' + (here === SOS_PAGE ? ' aria-current="page"' : '') + '><i></i>SOS</a>'; }

  function headerHTML() {
    return '<header class="sh-header" data-sahayta-layout="header"><div class="sh-wrap">' +
      '<a class="sh-brand" href="' + HOME + '" aria-label="Sahayta - home">' + logo(42) +
        '<span class="sh-brand-text"><span class="sh-brand-name">Sahayta</span><span class="sh-brand-tag">Crisis Response</span></span></a>' +
      '<nav class="sh-nav" aria-label="Main">' + navLinks() + sosLink() + '</nav>' +
      '<div class="sh-actions" id="sh-actions"></div>' +
      '<button type="button" class="sh-burger" id="menu-btn" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-menu">' + ICON.burger + '</button>' +
      '</div><div class="sh-mobile" id="mobile-menu">' + navLinks() + sosLink() + '<div class="sh-mobile-auth" id="sh-mobile-auth"></div></div></header>';
  }

  function footerHTML() {
    var yr = new Date().getFullYear();
    return '<footer class="sh-footer" data-sahayta-layout="footer"><div class="sh-foot"><div class="sh-foot-grid">' +
      '<div><a class="sh-foot-brand" href="' + HOME + '">' + logo(38) +
        '<span class="sh-brand-text"><span class="sh-brand-name" style="font-size:1.2rem">Sahayta</span><span class="sh-brand-tag">Crisis Response Platform</span></span></a>' +
        '<p>Empowering communities through verified crisis intelligence and coordinated emergency response.</p>' +
        '<a class="sh-help" href="tel:112">' + ICON.phone + 'In immediate danger? Call 112</a></div>' +
      '<div><h4>Emergency</h4><ul>' +
        '<li><a class="sh-foot-sos" href="' + SOS_PAGE + '">SOS Alert</a></li>' +
        '<li><a href="resource_directory_locator.html">Find Resources</a></li>' +
        '<li><a href="live_crisis_intelligence_map.html">Crisis Map</a></li></ul></div>' +
      '<div><h4>Community</h4><ul>' +
        '<li><a href="communication_verification_centre.html">Verification Center</a></li>' +
        '<li><a href="emergency_prepared_academy.html">Preparedness</a></li>' +
        '<li><a href="#volunteer" data-sh-doc="volunteer">Volunteer</a></li></ul></div>' +
      '</div><div class="sh-foot-bottom"><span>&copy; ' + yr + ' Sahayta Crisis Response. All rights reserved.</span>' +
      '<nav aria-label="Legal"><a href="#privacy-policy" data-sh-doc="privacy-policy">Privacy Policy</a><a href="#terms-of-service" data-sh-doc="terms-of-service">Terms of Service</a><a href="#contact" data-sh-doc="contact">Contact</a></nav>' +
      '</div></div></footer>';
  }

  /* ---------- account area (changes with login state) ---------- */
  function renderAuth() {
    var d = document.getElementById('sh-actions'), m = document.getElementById('sh-mobile-auth');
    if (!d || !m) return;
    var u = user();
    if (u) {
      var name = pretty(u.name), ini = initials(u.name);
      d.innerHTML = '<div class="sh-user"><button type="button" class="sh-user-btn" id="sh-user-btn" aria-haspopup="true" aria-expanded="false" title="' + esc(u.email || '') + '">' +
        '<span class="sh-avatar">' + esc(ini) + '</span><span>' + esc(first(u.name)) + '</span>' + ICON.chevron + '</button>' +
        '<div class="sh-menu" id="sh-menu" hidden><div class="sh-menu-head"><span class="sh-avatar sh-avatar-lg">' + esc(ini) + '</span><div><strong>' + esc(name) + '</strong><small>' + esc(u.email || '') + '</small></div></div>' +
        '<a class="sh-item" href="' + SOS_PAGE + '">' + ICON.shield + 'My SOS &amp; contacts</a>' +
        '<button type="button" class="sh-item sh-danger" data-sh-logout>' + ICON.logout + 'Log out</button></div></div>';
      m.innerHTML = '<div class="sh-mobile-user"><span class="sh-avatar sh-avatar-lg">' + esc(ini) + '</span><div><strong>' + esc(name) + '</strong><small>' + esc(u.email || '') + '</small></div></div>' +
        '<button type="button" class="sh-btn sh-btn-ghost" data-sh-logout>' + ICON.logout + 'Log out</button>';
    } else {
      d.innerHTML = '<a class="sh-btn sh-btn-ghost" href="' + loginHref() + '">Log in</a><a class="sh-btn sh-btn-primary" href="' + loginHref('signup') + '">Sign up</a>';
      m.innerHTML = '<a class="sh-btn sh-btn-ghost" href="' + loginHref() + '">Log in</a><a class="sh-btn sh-btn-primary" href="' + loginHref('signup') + '">Sign up</a>';
    }
  }

  /* ---------- dialog ---------- */
  var overlay, lastFocus;
  function openDoc(key) {
    var d = DOCS[key]; if (!d) return;
    if (!overlay) {
      overlay = document.createElement('div'); overlay.className = 'sh-overlay'; overlay.hidden = true;
      overlay.innerHTML = '<div class="sh-dialog" role="dialog" aria-modal="true" aria-labelledby="sh-dialog-title"><div class="sh-dialog-head"><h3 id="sh-dialog-title"></h3><button type="button" class="sh-x" aria-label="Close">' + ICON.close + '</button></div><div id="sh-dialog-body"></div></div>';
      document.body.appendChild(overlay);
      overlay.addEventListener('click', function (e) { if (e.target === overlay || e.target.closest('.sh-x')) closeDoc(); });
    }
    lastFocus = document.activeElement;
    overlay.querySelector('#sh-dialog-title').textContent = d.title;
    overlay.querySelector('#sh-dialog-body').innerHTML = d.html;
    overlay.hidden = false; document.body.classList.add('sh-lock');
    overlay.querySelector('.sh-dialog').scrollTop = 0; overlay.querySelector('.sh-x').focus();
    try { history.replaceState(null, '', '#' + key); } catch (e) {}
  }
  function closeDoc() {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true; document.body.classList.remove('sh-lock');
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* ---------- mount ---------- */
  function mount() {
    if (document.body.hasAttribute('data-sahayta-layout-off')) return;

    var style = document.createElement('style'); style.id = 'sahayta-layout-css'; style.textContent = CSS; document.head.appendChild(style);
    if (!document.querySelector('link[rel~="icon"]')) {
      var ic = document.createElement('link'); ic.rel = 'icon'; ic.type = 'image/svg+xml';
      ic.href = 'data:image/svg+xml,' + encodeURIComponent(logo(48).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
      document.head.appendChild(ic);
    }

    var holder = document.createElement('div');
    holder.innerHTML = headerHTML();
    var header = holder.firstElementChild;
    var oldHeader = document.querySelector('body header:not([data-sahayta-layout])');
    if (oldHeader) oldHeader.replaceWith(header); else document.body.insertBefore(header, document.body.firstChild);

    var hasMap = !!document.getElementById('crisis-map');
    if (hasMap) document.body.classList.add('sh-has-map');
    var oldFooter = document.querySelector('body footer:not([data-sahayta-layout])');
    if (oldFooter || (!hasMap && document.body.getAttribute('data-sahayta-footer') !== 'off')) {
      holder.innerHTML = footerHTML();
      var footer = holder.firstElementChild;
      if (oldFooter) oldFooter.replaceWith(footer); else document.body.appendChild(footer);
    }

    renderAuth();

    /* mobile menu */
    var btn = document.getElementById('menu-btn'), panel = document.getElementById('mobile-menu');
    function setMenu(open) { panel.classList.toggle('sh-open', open); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); btn.innerHTML = open ? ICON.close : ICON.burger; btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); }
    btn.addEventListener('click', function (e) { e.stopImmediatePropagation(); setMenu(!panel.classList.contains('sh-open')); });
    window.toggleMobileMenu = function () { setMenu(!panel.classList.contains('sh-open')); };   // old pages call this
    panel.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    window.addEventListener('resize', function () { if (window.innerWidth >= 960) setMenu(false); });

    /* account menu + log out (delegated, so it keeps working after re-rendering) */
    function menuEl() { return document.getElementById('sh-menu'); }
    function setUserMenu(open) { var b = document.getElementById('sh-user-btn'), mn = menuEl(); if (!b || !mn) return; mn.hidden = !open; b.setAttribute('aria-expanded', open ? 'true' : 'false'); }
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('#sh-user-btn');
      if (b) { var mn = menuEl(); setUserMenu(mn ? mn.hidden : false); return; }
      if (e.target.closest && e.target.closest('[data-sh-logout]')) {
        e.preventDefault(); if (Auth()) Auth().logout(false); setMenu(false); return;
      }
      var doc = e.target.closest && e.target.closest('[data-sh-doc]');
      if (doc) { e.preventDefault(); openDoc(doc.getAttribute('data-sh-doc')); return; }
      if (!(e.target.closest && e.target.closest('.sh-user'))) setUserMenu(false);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { setUserMenu(false); setMenu(false); closeDoc(); } });

    window.addEventListener('sahayta-auth-change', renderAuth);
    window.addEventListener('storage', function (e) { if (e.key === 'sahayta_token' || e.key === 'sahayta_user') renderAuth(); });

    var k = location.hash.slice(1); if (DOCS[k]) openDoc(k);
    window.SahaytaLayout = { openDoc: openDoc, closeDoc: closeDoc, refresh: renderAuth };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();