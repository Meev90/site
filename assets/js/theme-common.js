(function () {
  var KEY = 'falkTheme';
  var root = document.documentElement;

  function isDashboard() {
    var path = String(location.pathname || '').toLowerCase().replace(/\/+$/, '');
    return path === '/dashboard' || path === '/dashboard.html' || /\/dashboard\.html$/.test(path);
  }

  function getPreferred() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function isForcedLight() {
    return root.getAttribute('data-force-theme') === 'light' || !isDashboard();
  }

  function getTheme() {
    if (isForcedLight()) return 'light';
    try {
      return localStorage.getItem(KEY) || getPreferred();
    } catch (e) {
      return getPreferred();
    }
  }

  function setTheme(theme) {
    if (isForcedLight()) theme = 'light';
    root.setAttribute('data-theme', theme);
    if (isForcedLight()) return;
    try { localStorage.setItem(KEY, theme); } catch (e) {}
  }

  function icon(theme) {
    if (theme === 'dark') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.2M12 19.8V22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2 12h2.2M19.8 12H22M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  }

  function buildButton(className) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.id = 'themeToggle';
    btn.setAttribute('aria-label', 'تبديل الوضع');
    btn.innerHTML = icon(getTheme());
    btn.addEventListener('click', function () {
      var next = (root.getAttribute('data-theme') === 'dark') ? 'light' : 'dark';
      var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) {
        setTheme(next);
        btn.innerHTML = icon(next);
        return;
      }
      btn.classList.add('is-switching');
      setTimeout(function () {
        setTheme(next);
        btn.innerHTML = icon(next);
      }, 180);
      setTimeout(function () {
        btn.classList.remove('is-switching');
      }, 450);
    });
    return btn;
  }

  function mount() {
    // زر الدارك مود يظهر فقط في لوحة التحكم
    if (!isDashboard()) return;
    if (document.getElementById('themeToggle')) return;
    var menuBtn = document.getElementById('menuBtn');

    if (menuBtn && menuBtn.parentElement) {
      var parent = menuBtn.parentElement;
      var holder = menuBtn.parentElement.classList.contains('top-start')
        ? menuBtn.parentElement
        : null;
      if (!holder) {
        holder = document.createElement('div');
        holder.className = 'top-start';
        parent.insertBefore(holder, menuBtn);
        holder.appendChild(menuBtn);
      }
      holder.appendChild(buildButton('theme-btn'));
      return;
    }

    document.body.appendChild(buildButton('theme-float'));
  }

  setTheme(getTheme());
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }

  // ودجت الدعم بكل الصفحات (ما عدا /admin)
  if (!/^\/admin(\/|$)/i.test(String(location.pathname || ''))) {
    var s = document.createElement('script');
    s.src = '/js/support-widget.js';
    s.defer = true;
    document.head.appendChild(s);
  }

  // تتبع تواجد المستخدم المسجّل (للوحة النشاط)
  (function presence() {
    if (/^\/admin(\/|$)/i.test(String(location.pathname || ''))) return;
    function deviceId() {
      try {
        var id = localStorage.getItem('falkDeviceId');
        if (!id) {
          id = (crypto.randomUUID && crypto.randomUUID()) ||
            ('dev-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
          localStorage.setItem('falkDeviceId', id);
        }
        return id;
      } catch (e) { return ''; }
    }
    function isLoggedIn() {
      try {
        var a = JSON.parse(localStorage.getItem('falkActivation') || 'null');
        return !!(a && a.ok);
      } catch (e) { return false; }
    }
    var INTERVAL = 60000;
    function ping() {
      if (!isLoggedIn() || document.hidden) return;
      fetch('/api/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: deviceId(), seconds: 60 })
      }).catch(function () {});
    }
    setTimeout(ping, 4000);
    setInterval(ping, INTERVAL);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) ping();
    });
  })();
})();
