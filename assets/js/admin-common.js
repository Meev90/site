(function (global) {
  var TOKEN_KEY = 'falkAdminToken';
  var EMAIL_KEY = 'falkAdminEmail';

  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function getEmail() {
    try { return sessionStorage.getItem(EMAIL_KEY) || ''; } catch (e) { return ''; }
  }

  function setSession(token, email) {
    try {
      sessionStorage.setItem(TOKEN_KEY, token || '');
      sessionStorage.setItem(EMAIL_KEY, email || '');
    } catch (e) {}
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(EMAIL_KEY);
    } catch (e) {}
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
