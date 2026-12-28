/* =====================================================================
   SAHAYTA - shared login helper (include on every page)
   <script src="sahayta-auth.js"></script>
   Optional attribute:  data-require-login   -> visitors who are not signed in are sent to auth.html
   ===================================================================== */
(function () {
  'use strict';

  var TOKEN_KEY = 'sahayta_token';
  var USER_KEY = 'sahayta_user';
  var LOGIN_PAGE = 'auth.html';
  var HOME_PAGE = 'crisis_dashboard_homepage.html';
  var thisScript = document.currentScript;

  /* ---------- where is the backend? (tried in order until one answers) ---------- */
  function apiBases() {
    var list = [];
    if (window.SAHAYTA_API_BASE) list.push(String(window.SAHAYTA_API_BASE).replace(/\/$/, ''));
    var isLocal = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
    if (/^https?:$/.test(location.protocol)) {
      if (location.port === '5000') list.push('');                                   // page is served by the backend itself
      else if (isLocal) list.push(location.protocol + '//' + location.hostname + ':5000'); // Live Server / LAN
      else list.push('');                                                            // deployed behind one domain
    }
    if (location.protocol === 'file:' || isLocal) list.push('http://localhost:5000', 'http://127.0.0.1:5000');
    return list.filter(function (b, i) { return list.indexOf(b) === i; });
  }

  /* ---------- tiny API client ---------- */
  function request(path, opts) {
    opts = opts || {};
    var bases = apiBases(), i = 0;
    function attempt() {
      if (i >= bases.length) return Promise.resolve({ ok: false, status: 0, data: { message: 'Cannot reach the Sahayta server. Make sure the backend is running (npm start).' }, offline: true });
      var base = bases[i++];
      var ctrl = new AbortController(); var timer = setTimeout(function () { ctrl.abort(); }, 12000);
      var headers = { 'Content-Type': 'application/json' };
      if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
      return fetch(base + '/api/auth' + path, {
        method: opts.method || 'GET', headers: headers, signal: ctrl.signal,
        body: opts.body ? JSON.stringify(opts.body) : undefined
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          return { ok: res.ok && data.success !== false, status: res.status, data: data };
        });
      }).catch(function () { return attempt(); })        // network error -> try the next address
        .then(function (r) { clearTimeout(timer); return r; });
    }
    return attempt();
  }

  /* ---------- session ---------- */
  function decodeJwt(t) {
    try {
      var p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      while (p.length % 4) p += '=';
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p), function (c) { return c.charCodeAt(0); })));
    } catch (e) { return null; }
  }
  function getToken() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function getUser() { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (e) { return null; } }
  function isLoggedIn() {
    var t = getToken(); if (!t) return false;
    var p = decodeJwt(t); if (p && p.exp && p.exp * 1000 < Date.now()) { clearSession(); return false; }
    return !!getUser();
  }
  function saveSession(token, user) {
    try { localStorage.setItem(TOKEN_KEY, token); localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch (e) {}
  }
  // logging out also forgets the cached Medical ID and any text waiting to be pre-filled into an SOS
  function clearSession() { try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); localStorage.removeItem('sahayta_medical'); localStorage.removeItem('sahayta_prefill_sos'); } catch (e) {} }

  /* ---------- redirects ---------- */
  // only plain relative page names are allowed as "next" (stops open redirects like //evil.com)
  function safeNext(n, fallback) {
    n = String(n || '');
    if (/^[A-Za-z0-9_\-][A-Za-z0-9_\-.\/]*\.html([?#][^\s]*)?$/.test(n) && n.indexOf('..') === -1) return n;
    return fallback || HOME_PAGE;
  }
  function currentPage() { return (location.pathname.split('/').pop() || 'index.html') + location.search + location.hash; }
  function loginUrl(next) { return LOGIN_PAGE + '?next=' + encodeURIComponent(next || currentPage()); }

  /* ---------- actions ---------- */
  function login(email, password) {
    return request('/login', { method: 'POST', body: { email: String(email || '').trim(), password: password } }).then(function (r) {
      if (r.ok && r.data.token && r.data.user) saveSession(r.data.token, r.data.user);
      return r;
    });
  }
  function signup(name, email, password) {
    return request('/signup', { method: 'POST', body: { name: String(name || '').trim(), email: String(email || '').trim(), password: password } }).then(function (r) {
      if (r.ok && r.data.token && r.data.user) saveSession(r.data.token, r.data.user); // backend signs you in on signup
      return r;
    });
  }
  function logout(goToLogin) {
    clearSession(); renderNav();
    if (goToLogin) location.href = LOGIN_PAGE;
  }
  // fetch() that automatically sends the login token (for your own protected API calls)
  function authFetch(url, options) {
    options = options || {}; options.headers = Object.assign({}, options.headers, getToken() ? { Authorization: 'Bearer ' + getToken() } : {});
    return fetch(url, options);
  }
  function requireLogin() { if (!isLoggedIn()) location.replace(loginUrl()); }

  // confirm the saved token with the server (silent if the server is offline)
  function verify() {
    if (!isLoggedIn()) return Promise.resolve(false);
    return request('/me', { token: getToken() }).then(function (r) {
      if (r.offline) return true;
      if (r.status === 401) { clearSession(); renderNav(); return false; }
      if (r.ok && r.data.user) { saveSession(getToken(), r.data.user); renderNav(); }
      return true;
    });
  }

  /* ---------- header: shows "Login" or "Name | Logout" in the existing navigation ---------- */
  var LINK = 'text-text-secondary hover:text-primary-600 transition-colors';
  var MOBILE = 'block px-3 py-2 text-text-secondary hover:text-primary-600 hover:bg-primary-50 rounded-md transition-colors';
  function renderNav() {
    try { window.dispatchEvent(new Event('sahayta-auth-change')); } catch (e) {}   // sahayta-layout.js redraws the account menu
    var old = document.querySelectorAll('[data-sahayta-auth]');
    for (var k = 0; k < old.length; k++) old[k].remove();
    if (/(^|\/)auth\.html$/.test(location.pathname)) return;
    if (document.querySelector('[data-sahayta-layout]')) return;   // the shared header already shows Login / account

    var user = isLoggedIn() ? getUser() : null;
    var nav = document.querySelector('header nav');
    var menus = document.querySelectorAll('#mobile-menu');

    function make(tag, cls, text, href) {
      var el = document.createElement(tag);
      el.className = cls; el.setAttribute('data-sahayta-auth', '1'); el.textContent = text;
      if (href) el.href = href;
      return el;
    }
    function wireLogout(el) { el.href = '#'; el.addEventListener('click', function (e) { e.preventDefault(); logout(false); }); return el; }

    if (nav) {
      if (user) {
        var who = make('span', 'text-text-primary font-medium', '\uD83D\uDC64 ' + String(user.name || 'Account').slice(0, 18));
        who.style.whiteSpace = 'nowrap'; who.title = user.email || '';
        nav.appendChild(who);
        nav.appendChild(wireLogout(make('a', LINK, 'Logout')));
      } else {
        nav.appendChild(make('a', 'text-primary-600 font-semibold', 'Login', loginUrl()));
      }
    }
    for (var m = 0; m < menus.length; m++) {
      var box = menus[m].firstElementChild || menus[m];
      if (user) {
        var label = make('div', 'px-3 py-2 text-text-primary font-medium', '\uD83D\uDC64 ' + String(user.name || 'Account').slice(0, 24));
        box.appendChild(label); box.appendChild(wireLogout(make('a', MOBILE, 'Logout')));
      } else {
        box.appendChild(make('a', MOBILE, 'Login', loginUrl()));
      }
    }
  }

  window.addEventListener('storage', function (e) { if (e.key === TOKEN_KEY || e.key === USER_KEY) renderNav(); }); // other tab logged in/out

  window.SahaytaAuth = {
    login: login, signup: signup, logout: logout, verify: verify, request: request, authFetch: authFetch,
    isLoggedIn: isLoggedIn, getUser: getUser, getToken: getToken, requireLogin: requireLogin,
    safeNext: safeNext, loginUrl: loginUrl, HOME_PAGE: HOME_PAGE, LOGIN_PAGE: LOGIN_PAGE
  };

  // Pages that already load this file get the shared header/footer automatically -
  // sahayta-layout.js is fetched from the same folder, so no extra <script> tag is needed.
  function loadLayout() {
    if (window.__sahaytaLayout || document.querySelector('script[src*="sahayta-layout.js"]')) return;
    if (!document.querySelector('body header, body footer')) return;               // pages without a header/footer (login, etc.)
    if (document.body.hasAttribute('data-sahayta-layout-off')) return;
    var src = thisScript && thisScript.src ? thisScript.src.replace(/sahayta-auth\.js(\?.*)?$/, 'sahayta-layout.js') : 'sahayta-layout.js';
    var tag = document.createElement('script'); tag.src = src;
    tag.onerror = function () { if (window.console) console.warn('Sahayta: could not load ' + src + ' - copy sahayta-layout.js next to sahayta-auth.js'); };
    document.body.appendChild(tag);
  }

  function start() {
    if (thisScript && thisScript.hasAttribute('data-require-login')) { requireLogin(); if (!isLoggedIn()) return; }
    renderNav(); verify(); loadLayout();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();