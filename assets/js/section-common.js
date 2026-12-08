/* حماية الصفحات + قائمة التنقل (للصفحات بعد التفعيل) */
(function () {
  function deviceId() {
    try {
      var id = localStorage.getItem('falkDeviceId');
      if (!id) {
        id = (crypto.randomUUID && crypto.randomUUID()) ||
          ('dev-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
        localStorage.setItem('falkDeviceId', id);
      }
      return id;
    } catch (e) {
      return '';
    }
  }

  function localOk() {
    try {
      var a = JSON.parse(localStorage.getItem('falkActivation') || 'null');
      return !!(a && a.ok);
    } catch (e) {
      return false;
    }
  }

  function onboardDone() {
    try {
      var o = JSON.parse(localStorage.getItem('falkOnboarding') || 'null');
      return !!(o && o.done);
    } catch (e) {
      return false;
    }
  }

  if (!localOk()) {
    location.replace('/index.html');
    return;
  }

  fetch('/api/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId: deviceId() })
  })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      if (!d || !d.activated) {
        try { localStorage.removeItem('falkActivation'); } catch (e) {}
        location.replace('/index.html');
        return;
      }
      if (d.onboarded) {
        try {
          var cur = JSON.parse(localStorage.getItem('falkOnboarding') || 'null') || {};
          cur.done = true;
          cur.at = cur.at || new Date().toISOString();
          localStorage.setItem('falkOnboarding', JSON.stringify(cur));
        } catch (e) {}
        return;
      }
      try { localStorage.removeItem('falkOnboarding'); } catch (e) {}
      location.replace('/onboarding.html');
    })
    .catch(function () {
      if (!onboardDone()) location.replace('/onboarding.html');
    });

  var PAGE = document.body.dataset.page || '';
  var LINKS = [
    { title: 'الرئيسية', href: '/index.html', id: 'home' },
    { title: 'لوحة التحكم', href: '/dashboard.html', id: 'dashboard' },
    { title: 'الوثائق الحكومية', href: '/documents.html', id: 'documents' },
    { title: 'اختيار المنتج', href: '/product.html', id: 'product' },
    { title: 'متجر سلة', href: '/salla.html', id: 'salla' },
    { title: 'التصميم', href: '/design.html', id: 'design' },
    { title: 'التسويق', href: '/marketing.html', id: 'marketing' },
    { title: 'الأدوات', href: '/tools.html', id: 'tools' }
  ];
  var ARROW = '<svg class="menu-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 18 6 6M6 17V6h11"/></svg>';
  var navList = document.getElementById('navList');
  if (navList) {
    LINKS.forEach(function (item, i) {
      var li = document.createElement('li');
      li.innerHTML = '<a style="--order:' + i + '"><span class="num"></span><span class="t"></span>' + ARROW + '</a>';
      var a = li.querySelector('a');
      a.href = item.href;
      if (item.id === PAGE) a.className = 'active';
      li.querySelector('.num').textContent = String(i + 1).padStart(2, '0');
      li.querySelector('.t').textContent = item.title;
      navList.appendChild(li);
    });
  }

  var menuBtn = document.getElementById('menuBtn');
  var navOverlay = document.getElementById('navOverlay');
  var navClose = document.getElementById('navClose');
  if (!menuBtn || !navOverlay || !navClose) return;

  var menuClosing = false;
  function openMenu() {
    if (menuClosing) return;
    navOverlay.classList.remove('closing');
    navOverlay.classList.add('open');
    navOverlay.setAttribute('aria-hidden', 'false');
    menuBtn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    navClose.focus();
  }
  function closeMenu() {
    if (!navOverlay.classList.contains('open') || menuClosing) return;
    menuClosing = true;
    navOverlay.classList.remove('open');
    navOverlay.classList.add('closing');
    navOverlay.setAttribute('aria-hidden', 'true');
    menuBtn.setAttribute('aria-expanded', 'false');
    var finish = function () {
      navOverlay.classList.remove('closing');
      document.body.style.overflow = '';
      menuClosing = false;
      menuBtn.focus();
    };
    var onEnd = function (e) {
      if (e.target !== navOverlay) return;
      navOverlay.removeEventListener('animationend', onEnd);
      finish();
    };
    navOverlay.addEventListener('animationend', onEnd);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
  }
  menuBtn.addEventListener('click', openMenu);
  navClose.addEventListener('click', closeMenu);
  navOverlay.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeMenu();
  });

  var navBottom = navOverlay.querySelector('.nav-bottom');
  if (navBottom && !document.getElementById('navLogout')) {
    var logoutBtn = document.createElement('button');
    logoutBtn.type = 'button';
    logoutBtn.id = 'navLogout';
    logoutBtn.className = 'nav-logout';
    logoutBtn.textContent = 'تسجيل خروج';
    logoutBtn.addEventListener('click', function () {
      try {
        localStorage.removeItem('falkActivation');
        localStorage.removeItem('falkOnboarding');
        localStorage.removeItem('falkSupportState');
      } catch (e) {}
      location.href = '/';
    });
    navBottom.insertBefore(logoutBtn, navBottom.firstChild);
  }
})();
