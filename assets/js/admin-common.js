(function (global) {
  var TOKEN_KEY = 'falkAdminToken';
  var EMAIL_KEY = 'falkAdminEmail';

  function storageGet(key) {
    try {
      return localStorage.getItem(key) || sessionStorage.getItem(key) || '';
    } catch (e) { return ''; }
  }

  function storageSet(key, value) {
    try { localStorage.setItem(key, value || ''); } catch (e) {}
    try { sessionStorage.setItem(key, value || ''); } catch (e) {}
  }

  function storageDel(key) {
    try { localStorage.removeItem(key); } catch (e) {}
    try { sessionStorage.removeItem(key); } catch (e) {}
  }

  function getToken() {
    return storageGet(TOKEN_KEY);
  }

  function getEmail() {
    return storageGet(EMAIL_KEY);
  }

  function setSession(token, email) {
    storageSet(TOKEN_KEY, token || '');
    storageSet(EMAIL_KEY, email || '');
  }

  function clearSession() {
    storageDel(TOKEN_KEY);
    storageDel(EMAIL_KEY);
  }

  async function api(path, options) {
    options = options || {};
    var headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    var token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;
    var res = await fetch('/api/admin' + path, Object.assign({}, options, { headers: headers }));
    var data = {};
    try { data = await res.json(); } catch (e) {}
    // 401 = جلسة منتهية → خروج. 403 = صلاحية ناقصة → نبقى داخل اللوحة
    if (res.status === 401) {
      clearSession();
      if (!/\/admin\/login\.html$/i.test(location.pathname)) {
        location.replace('/admin/login.html');
      }
    }
    return { res: res, data: data };
  }

  function fmtDate(v) {
    if (!v) return '—';
    try {
      return new Date(v).toLocaleString('ar-SA', {
        year: 'numeric', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
    } catch (e) {
      return String(v);
    }
  }

  function statusPill(status) {
    if (status === 'ready' || status === 'dashboard') return '<span class="pill ok">مكتمل</span>';
    if (status === 'activated' || status === 'onboarding') return '<span class="pill warn">قيد التعرف</span>';
    if (status === 'disabled') return '<span class="pill bad">موقوف</span>';
    return '<span class="pill">متاح</span>';
  }

  function toast(msg, isErr) {
    var el = document.getElementById('adminToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'adminToast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.toggle('err', !!isErr);
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 2800);
  }

  global.FalkAdmin = {
    getToken: getToken,
    getEmail: getEmail,
    setSession: setSession,
    clearSession: clearSession,
    api: api,
    fmtDate: fmtDate,
    statusPill: statusPill,
    toast: toast
  };
})(window);
