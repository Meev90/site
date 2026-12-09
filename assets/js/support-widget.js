(function () {
  if (window.__falkSupportMounted) return;
  window.__falkSupportMounted = true;
  if (/^\/admin(\/|$)/i.test(location.pathname)) return;

  var STORE_KEY = 'falkSupportState';
  var TOPICS_GUEST = [
    { id: 'other', label: 'استفسار عام' },
    { id: 'account', label: 'الحساب والتفعيل' },
    { id: 'payment', label: 'مشكلة بالدفع' }
  ];
  var TOPICS_USER = [
    { id: 'other', label: 'استفسار عام' },
    { id: 'docs', label: 'الوثائق الحكومية' },
    { id: 'product', label: 'اختيار المنتج' },
    { id: 'salla', label: 'متجر سلة' },
    { id: 'design', label: 'التصميم' },
    { id: 'marketing', label: 'التسويق' },
    { id: 'tools', label: 'الأدوات' },
    { id: 'account', label: 'الحساب والتفعيل' }
  ];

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

  function isActivatedLocally() {
    try {
      var a = JSON.parse(localStorage.getItem('falkActivation') || 'null');
      return !!(a && a.ok);
    } catch (e) { return false; }
  }

  function loadStore() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || 'null') || {}; }
    catch (e) { return {}; }
  }

  var saveTimer = null;
  function saveStore(patch) {
    try {
      var cur = loadStore();
      Object.assign(cur, patch || {});
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(cur)); } catch (e) {}
      }, 250);
      // احتفظ بالنسخة في الذاكرة فورًا عبر الكتابة المتزامنة للمفاتيح الحرجة فقط عند الإغلاق
      window.__falkSupportMem = cur;
    } catch (e) {}
  }
  function saveStoreNow(patch) {
    try {
      var cur = Object.assign(loadStore(), window.__falkSupportMem || {}, patch || {});
      localStorage.setItem(STORE_KEY, JSON.stringify(cur));
      window.__falkSupportMem = cur;
    } catch (e) {}
  }

  function icon(name) {
    var map = {
      chat: '<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.7-.3-3.9-.9L3 21l1.5-4.4A8.4 8.4 0 0 1 3.5 12 8.5 8.5 0 1 1 21 12Z"/>',
      x: '<path d="M7 7l10 10M17 7 7 17"/>',
      image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 15-4.5-4.5L9 18"/>'
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (map[name] || map.chat) + '</svg>';
  }

  function ensureCss() {
    if (document.getElementById('falkSupportCss')) return;
    var link = document.createElement('link');
    link.id = 'falkSupportCss';
    link.rel = 'stylesheet';
    link.href = '/css/support-widget.css';
    document.head.appendChild(link);
  }
  ensureCss();

  var root = document.createElement('div');
  root.className = 'falk-support-root';
  root.innerHTML =
    '<button type="button" class="falk-support-btn" id="falkSupportBtn" aria-label="الدعم">' +
      '<span class="dot" id="falkSupportDot">1</span>' + icon('chat') +
    '</button>' +
    '<div class="falk-toast" id="falkSupportToast">وصلك رد من الدعم</div>' +
    '<div class="falk-support-panel" id="falkSupportPanel" hidden>' +
      '<div class="falk-card">' +
        '<div class="falk-card-head">' +
          '<button type="button" class="falk-x" id="falkSupportClose" aria-label="إغلاق">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="falk-card-body" id="falkSupportBody"></div>' +
        '<form class="falk-compose" id="falkSupportForm" hidden>' +
          '<label class="attach" title="إرفاق صورة">' + icon('image') +
            '<input type="file" id="falkSupportFile" accept="image/jpeg,image/png,image/webp,image/gif">' +
          '</label>' +
          '<input type="text" id="falkSupportInput" maxlength="1000" placeholder="اكتب رسالتك..." autocomplete="off">' +
          '<button type="submit" aria-label="إرسال">↑</button>' +
        '</form>' +
        '<div class="falk-sheet" id="falkSupportSheet">' +
          '<div class="falk-sheet-card">' +
            '<h4>وش تبغى تسوي؟</h4>' +
            '<p>تقدر تخفي المحادثة وترجع لها لاحقًا، أو تنهيها بالكامل.</p>' +
            '<div class="falk-list">' +
              '<button type="button" class="soft" id="falkHideChat">إخفاء المحادثة</button>' +
              '<button type="button" class="primary" id="falkEndChat">إنهاء المحادثة</button>' +
              '<button type="button" class="soft" id="falkCancelSheet">تراجع</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(root);

  var btn = document.getElementById('falkSupportBtn');
  var panel = document.getElementById('falkSupportPanel');
  var card = panel.querySelector('.falk-card');
  var body = document.getElementById('falkSupportBody');
  var form = document.getElementById('falkSupportForm');
  var input = document.getElementById('falkSupportInput');
  var fileInput = document.getElementById('falkSupportFile');
  var sheet = document.getElementById('falkSupportSheet');
  var toast = document.getElementById('falkSupportToast');
  var dot = document.getElementById('falkSupportDot');

  function setCompactCard(on) {
    if (card) card.classList.toggle('falk-card-compact', !!on);
  }

  var saved = loadStore();
  var state = {
    open: false,
    step: 'home',
    registered: false,
    email: '',
    name: '',
    topic: null,
    whatsapp: '',
    note: '',
    threadId: saved.threadId || null,
    lastId: saved.lastId || 0,
    lastSeenStaffId: saved.lastSeenStaffId || 0,
    unread: 0,
    polling: null
  };

  function setUnread(n) {
    state.unread = n > 0 ? n : 0;
    if (state.unread) {
      btn.classList.add('has-new');
      dot.textContent = state.unread > 9 ? '9+' : String(state.unread);
    } else btn.classList.remove('has-new');
  }

  function showToast() {
    // نكتفي بالرقم الأحمر على زر الدعم بدون إشعار نصي
  }

  function setOpen(on) {
    state.open = !!on;
    panel.hidden = !on;
    panel.classList.toggle('open', on);
    sheet.classList.remove('open');
    if (on) {
      setUnread(0);
      toast.classList.remove('show');
      // إعادة فتح سريعة إذا المحادثة جاهزة على الشاشة
      if (state.threadId && state.step === 'chat' && document.getElementById('falkSupportMsgs')) {
        form.hidden = false;
        ensurePolling();
        pull(true);
        input.focus();
        return;
      }
      if (state.threadId && state.step === 'closed' && document.getElementById('falkClosedBox')) {
        ensurePolling();
        return;
      }
      boot();
    } else {
      ensurePolling();
    }
  }

  btn.addEventListener('click', function () { setOpen(!state.open); });
  toast.addEventListener('click', function () { setOpen(true); });

  document.getElementById('falkSupportClose').addEventListener('click', function () {
    if (state.threadId && state.step === 'chat') sheet.classList.add('open');
    else setOpen(false);
  });
  document.getElementById('falkCancelSheet').addEventListener('click', function () { sheet.classList.remove('open'); });
  document.getElementById('falkHideChat').addEventListener('click', function () {
    sheet.classList.remove('open');
    setOpen(false);
    saveStore({ threadId: state.threadId, lastId: state.lastId, lastSeenStaffId: state.lastSeenStaffId });
  });
  document.getElementById('falkEndChat').addEventListener('click', async function () {
    sheet.classList.remove('open');
    try {
      if (state.threadId) {
        await fetch('/api/support/thread/close', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: deviceId(), threadId: state.threadId })
        });
      }
    } catch (e) {}
    state.threadId = null;
    state.lastId = 0;
    state.topic = null;
    state.name = '';
    state.step = 'home';
    saveStore({ threadId: null, lastId: 0 });
    setOpen(false);
  });

  function refreshAuthState() {
    // المصدر الوحيد: هل المستخدم مسجّل دخول الآن؟ (مو هل الجهاز انربط قبل)
    state.registered = isActivatedLocally();
    // لا نمسح إيميل الزائر اللي كتبه — أي إيميل صالح يكفي
  }

  function showStep(html, after) {
    var empty = !body.innerHTML.trim();
    if (empty) {
      body.innerHTML = html;
      body.classList.add('falk-fade-in');
      if (after) after();
      return;
    }
    body.classList.remove('falk-fade-in');
    body.classList.add('falk-fade-out');
    setTimeout(function () {
      body.innerHTML = html;
      body.classList.remove('falk-fade-out');
      body.classList.add('falk-fade-in');
      if (after) after();
    }, 120);
  }

  async function applyThreadMeta(thread) {
    if (!thread) return;
    if (thread.visitorName) state.name = thread.visitorName;
    if (thread.topic) {
      state.topic = { id: thread.topic, label: thread.topicLabel || thread.topic };
    }
  }

  async function resumeClosedThread(threadId, ratedHint) {
    if (!threadId) return false;
    try {
      var msgRes = await fetch(
        '/api/support/messages?deviceId=' + encodeURIComponent(deviceId()) +
        '&threadId=' + encodeURIComponent(threadId)
      );
      var msgData = await msgRes.json();
      if (!msgData || !msgData.ok) return false;
      await applyThreadMeta(msgData.thread);
      state.threadId = threadId;
      if (msgData.status === 'closed') {
        renderClosed(msgData.messages || [], ratedHint != null ? !!ratedHint : !!msgData.rated);
        return true;
      }
      state.step = 'chat';
      renderChat();
      return true;
    } catch (e) {
      return false;
    }
  }

  async function boot() {
    refreshAuthState();

    // افتح الواجهة فورًا بدون انتظار الشبكة
    if (state.threadId && state.step === 'chat') {
      renderChat();
    } else if (state.threadId && state.step === 'closed') {
      // نرسم شاشة الإغلاق مباشرة، ثم نحدّث من الشبكة
      renderClosed([], loadStore().ratedThreadId === state.threadId);
    } else {
      state.step = 'home';
      renderHome();
    }

    try {
      var res = await fetch('/api/support/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: deviceId() })
      });
      var data = await res.json();
      if (data && data.ok) {
        refreshAuthState();
        if (state.registered && data.accountEmail) state.email = data.accountEmail;
        state.whatsapp = ((data.settings && data.settings.support_whatsapp) || '').replace(/\D/g, '');
        state.note = (data.settings && data.settings.support_note) || '';

        // محادثة مفتوحة → استئناف
        var canResume = !!(data.thread && data.thread.id && (state.registered || state.threadId));
        if (canResume) {
          state.threadId = data.thread.id;
          await applyThreadMeta(data.thread);
          state.step = 'chat';
          renderChat();
          return;
        }

        // محادثة مقفلة بدون تقييم → رجّع شاشة التقييم
        var pending = data.pendingClose && data.pendingClose.thread;
        if (pending && pending.id && (state.registered || state.threadId === pending.id || !data.thread)) {
          var ok = await resumeClosedThread(pending.id, !!data.pendingClose.rated);
          if (ok) return;
        }
      }

      // threadId محلي (حتى لو step=home بعد تحديث الصفحة)
      if (state.threadId) {
        var resumed = await resumeClosedThread(state.threadId);
        if (resumed) return;
      }

      if (state.step === 'home') renderHome();
    } catch (e) {}
  }

  function renderHome() {
    form.hidden = true;
    setCompactCard(true);
    showStep(
      '<div class="falk-hello">كيف نقدر نساعدك؟</div>' +
      '<p class="falk-sub">' + (state.note || 'اختر طريقة التواصل المناسبة لك.') + '</p>' +
      '<div class="falk-list">' +
        '<button type="button" class="primary" data-ch="live">بدء محادثة مباشرة</button>' +
        '<button type="button" class="soft" data-ch="wa"' + (state.whatsapp ? '' : ' disabled') + '>' +
          (state.whatsapp ? 'التواصل عبر واتساب' : 'واتساب غير متاح حاليًا') +
        '</button>' +
      '</div>',
      function () {
        body.querySelectorAll('[data-ch]').forEach(function (el) {
          el.addEventListener('click', function () {
            if (el.disabled) return;
            if (el.dataset.ch === 'wa') {
              location.href = 'https://wa.me/' + state.whatsapp;
              return;
            }
            state.step = 'identity';
            renderIdentity();
          });
        });
      }
    );
  }

  function renderIdentity() {
    refreshAuthState();
    form.hidden = true;
    setCompactCard(true);
    var needEmail = !state.registered;
    var nameVal = state.name || '';
    showStep(
      '<div class="falk-hello">' + (needEmail ? 'خلّنا نتعرّف عليك' : 'قبل ما نبدأ') + '</div>' +
      '<p class="falk-sub">' +
        (needEmail
          ? 'الاسم والإيميل مطلوبان عشان نقدر نرد عليك.'
          : 'الاسم مطلوب عشان نناديك أثناء المحادثة.') +
      '</p>' +
      '<div class="falk-form">' +
        '<div class="falk-field"><label for="falkSupName">الاسم *</label>' +
          '<input id="falkSupName" autocomplete="name" required placeholder="اكتب اسمك" value="' + nameVal.replace(/"/g, '&quot;') + '"></div>' +
        (needEmail
          ? '<div class="falk-field"><label for="falkSupEmail">الإيميل *</label>' +
            '<input id="falkSupEmail" type="email" autocomplete="email" required placeholder="name@email.com" value=""></div>'
          : '') +
        '<div class="falk-err" id="falkSupErr"></div>' +
        '<div class="falk-actions">' +
          '<button type="button" class="falk-btn ghost" id="falkBackHome">رجوع</button>' +
          '<button type="button" class="falk-btn" id="falkNextId">متابعة</button>' +
        '</div>' +
      '</div>',
      function () {
        document.getElementById('falkBackHome').onclick = function () { state.step = 'home'; renderHome(); };
        document.getElementById('falkNextId').onclick = function () {
          var name = document.getElementById('falkSupName').value.trim();
          var err = document.getElementById('falkSupErr');
          if (name.length < 2) { err.textContent = 'الاسم مطلوب. اكتبه بشكل واضح.'; return; }
          state.name = name;
          if (needEmail) {
            var email = document.getElementById('falkSupEmail').value.trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
              err.textContent = 'الإيميل مطلوب. تأكد من كتابته صح.';
              return;
            }
            state.email = email;
          }
          state.step = 'topic';
          renderTopics();
        };
        var el = document.getElementById('falkSupName');
        if (el) el.focus();
      }
    );
  }

  function renderTopics() {
    refreshAuthState();
    form.hidden = true;
    setCompactCard(true);
    var topics = state.registered ? TOPICS_USER : TOPICS_GUEST;
    var items = topics.map(function (t, i) {
      return '<button type="button" class="' + (i === 0 ? 'primary' : 'soft') + '" data-topic="' + t.id + '">' + t.label + '</button>';
    }).join('');

    showStep(
      '<div class="falk-hello">عن وش حاب تسأل؟</div>' +
      '<p class="falk-sub">' +
        (state.registered
          ? 'اختر القسم المناسب، وبيرد عليك الدعم في أقرب وقت.'
          : 'هذي أقسام الزوار. اختر اللي يناسبك.') +
      '</p>' +
      '<div class="falk-list falk-topics">' + items + '</div>' +
      '<div class="falk-actions" style="margin-top:14px">' +
        '<button type="button" class="falk-btn ghost" id="falkBackId">رجوع</button>' +
      '</div>',
      function () {
        document.getElementById('falkBackId').onclick = function () { state.step = 'identity'; renderIdentity(); };
        body.querySelectorAll('[data-topic]').forEach(function (el) {
          el.addEventListener('click', async function () {
            var topic = topics.find(function (t) { return t.id === el.dataset.topic; });
            if (!topic) return;
            state.topic = topic;
            body.querySelectorAll('[data-topic]').forEach(function (b) { b.disabled = true; });
            state.step = 'chat';
            renderChatShell(true);
            try {
              await startThread();
              renderChatShell(false);
              await pull(false);
              ensurePolling();
            } catch (e) {
              state.step = 'topic';
              renderTopics();
              alert(e.message || 'تعذّر فتح المحادثة');
            }
          });
        });
      }
    );
  }

  async function startThread() {
    refreshAuthState();
    var emailToSend = String(state.email || '').trim().toLowerCase();
    // زائر: أي إيميل كتبه يكفي. مسجّل: السيرفر ياخذ إيميل الحساب
    if (!state.registered && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailToSend)) {
      throw new Error('الإيميل مطلوب. تأكد من كتابته صح.');
    }
    var res = await fetch('/api/support/thread', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: deviceId(),
        name: state.name,
        email: emailToSend,
        loggedIn: !!state.registered,
        topic: state.topic.id,
        topicLabel: state.topic.label
      })
    });
    var data = await res.json();
    if (!data || !data.ok) throw new Error((data && data.message) || 'فشل فتح المحادثة');
    state.threadId = data.thread.id;
    state.lastId = 0;
    saveStoreNow({ threadId: state.threadId, lastId: 0 });
  }

  function scrollMsgs(box) {
    if (!box) return;
    requestAnimationFrame(function () { box.scrollTop = box.scrollHeight; });
  }

  function phoneAnsweredIds() {
    try {
      var cur = loadStore();
      return Array.isArray(cur.phoneAnswered) ? cur.phoneAnswered : [];
    } catch (e) { return []; }
  }

  function markPhoneAnswered(msgId) {
    var ids = phoneAnsweredIds();
    var id = String(msgId || '');
    if (!id || ids.indexOf(id) !== -1) return;
    ids.push(id);
    saveStoreNow({ phoneAnswered: ids.slice(-40) });
  }

  async function sendPhoneNumber(phone, msgId) {
    if (!state.threadId || state.step !== 'chat') return;
    var text = 'رقم الجوال: ' + phone;
    var box = document.getElementById('falkSupportMsgs');
    appendBubble(box, { sender: 'user', body: text, _temp: true });
    scrollMsgs(box);
    markPhoneAnswered(msgId);
    try {
      var res = await fetch('/api/support/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: deviceId(), threadId: state.threadId, body: text })
      });
      var data = await res.json();
      if (!data || !data.ok) {
        var bad = box && box.querySelector('[data-temp="1"]');
        if (bad) bad.remove();
        return;
      }
      renderMessages([data.message], true);
    } catch (e) {
      var gone = box && box.querySelector('[data-temp="1"]');
      if (gone) gone.remove();
    }
  }

  function appendBubble(box, m) {
    if (!box) return null;
    var div = document.createElement('div');
    div.className = 'falk-bubble ' + (m.sender === 'staff' ? 'staff' : 'user');
    if (m._temp) div.dataset.temp = '1';
    if (m.id) div.dataset.id = String(m.id);
    if (m.kind === 'image' && m.imageUrl) {
      var img = document.createElement('img');
      img.src = m.imageUrl;
      img.alt = 'صورة';
      img.decoding = 'async';
      img.addEventListener('click', function () { window.open(m.imageUrl, '_blank', 'noopener'); });
      div.appendChild(img);
    } else {
      var text = document.createElement('div');
      text.textContent = m.body || '';
      div.appendChild(text);

      if (m.sender === 'staff' && m.kind === 'phone_request' && m.id) {
        var answered = phoneAnsweredIds().indexOf(String(m.id)) !== -1;
        if (answered) {
          var done = document.createElement('div');
          done.className = 'falk-phone-done';
          done.textContent = 'تم إرسال رقم الجوال';
          div.appendChild(done);
        } else {
          var formEl = document.createElement('div');
          formEl.className = 'falk-phone-ask';
          formEl.innerHTML =
            '<label>رقم جوالك</label>' +
            '<div class="falk-phone-row">' +
              '<input type="tel" inputmode="tel" autocomplete="tel" placeholder="05xxxxxxxx" maxlength="20" dir="ltr">' +
              '<button type="button">إرسال</button>' +
            '</div>' +
            '<div class="falk-phone-err"></div>';
          var phoneInput = formEl.querySelector('input');
          var errEl = formEl.querySelector('.falk-phone-err');
          formEl.querySelector('button').addEventListener('click', function () {
            var phone = (phoneInput.value || '').replace(/\s+/g, '').trim();
            if (!/^(\+?\d{8,15})$/.test(phone)) {
              errEl.textContent = 'اكتب رقم جوال صحيح.';
              return;
            }
            formEl.querySelector('button').disabled = true;
            phoneInput.disabled = true;
            sendPhoneNumber(phone, m.id);
            formEl.replaceWith((function () {
              var d = document.createElement('div');
              d.className = 'falk-phone-done';
              d.textContent = 'تم إرسال رقم الجوال';
              return d;
            })());
          });
          div.appendChild(formEl);
        }
      }
    }
    box.appendChild(div);
    return div;
  }

  function renderMessages(list, append) {
    var box = document.getElementById('falkSupportMsgs');
    if (!box) return;
    if (!append) {
      box.innerHTML = '';
      // امسح المؤقتة
    }
    var added = false;
    list.forEach(function (m) {
      if (append && m.id && m.id <= state.lastId) return;
      // تجاهل تكرار رسالة مؤقتة صارت حقيقية بنفس النص
      if (append && m.sender === 'user') {
        var temp = box.querySelector('[data-temp="1"]');
        if (temp && temp.textContent === (m.body || '')) {
          temp.removeAttribute('data-temp');
          if (m.id) temp.dataset.id = String(m.id);
          if (m.id > state.lastId) state.lastId = m.id;
          return;
        }
      }
      appendBubble(box, m);
      added = true;
      if (m.id > state.lastId) state.lastId = m.id;
      if (m.sender === 'staff' && m.id > state.lastSeenStaffId && state.open && state.step === 'chat') {
        state.lastSeenStaffId = m.id;
      }
    });
    if (added || !append) scrollMsgs(box);
    saveStore({
      threadId: state.threadId,
      lastId: state.lastId,
      lastSeenStaffId: state.lastSeenStaffId
    });
  }

  function renderChatShell(opening) {
    form.hidden = false;
    setCompactCard(false);
    body.innerHTML =
      '<div class="falk-hello" style="font-size:1.2rem;margin-bottom:4px">' +
        (state.topic ? state.topic.label : 'محادثة الدعم') +
      '</div>' +
      '<p class="falk-sub" style="margin-bottom:12px">' +
        (opening ? 'جاري فتح المحادثة...' : 'فريق الدعم بيرد عليك قريب.') +
      '</p>' +
      '<div class="falk-msgs" id="falkSupportMsgs"></div>';
    input.focus();
  }

  function renderChat() {
    renderChatShell(false);
    pull(false);
    ensurePolling();
  }

  function startNewChatFlow() {
    state.threadId = null;
    state.topic = null;
    state.lastId = 0;
    saveStoreNow({ threadId: null, lastId: 0, ratedThreadId: null });
    if (state.name && state.name.length >= 2) {
      state.step = 'topic';
      renderTopics();
    } else {
      state.step = 'identity';
      renderIdentity();
    }
  }

  function closeToIdentity() {
    state.threadId = null;
    state.topic = null;
    state.lastId = 0;
    state.name = '';
    state.email = state.registered ? state.email : '';
    state.step = 'identity';
    saveStoreNow({ threadId: null, lastId: 0, ratedThreadId: null });
    renderIdentity();
  }

  function bindClosedActions() {
    var newBtn = document.getElementById('falkNewChat');
    var closeBtn = document.getElementById('falkCloseChat');
    if (newBtn) newBtn.onclick = startNewChatFlow;
    if (closeBtn) closeBtn.onclick = closeToIdentity;
  }

  function renderClosed(list, alreadyRated) {
    var closedThreadId = state.threadId;
    form.hidden = true;
    setCompactCard(true);
    state.step = 'closed';
    var rated = !!alreadyRated || (loadStore().ratedThreadId === closedThreadId);

    (list || []).forEach(function (m) {
      if (m.id > state.lastId) state.lastId = m.id;
    });
    saveStore({ threadId: closedThreadId, lastId: state.lastId });

    body.innerHTML =
      '<div class="falk-closed-view">' +
        '<div class="falk-closed-actions" id="falkClosedBox"></div>' +
      '</div>';

    var closedBox = document.getElementById('falkClosedBox');
    if (rated) {
      closedBox.innerHTML =
        '<div class="falk-closed-ask">شكرًا لتقييمك</div>' +
        '<p class="falk-sub" style="margin-bottom:12px;text-align:center">تم استلام رأيك، ونشتغل دايم على تحسين الخدمة.</p>' +
        '<div class="falk-list">' +
          '<button type="button" class="primary" id="falkNewChat">فتح محادثة جديدة</button>' +
          '<button type="button" class="soft" id="falkCloseChat">إغلاق</button>' +
        '</div>';
      bindClosedActions();
      return;
    }

    closedBox.innerHTML =
      '<div class="falk-closed-ask">كيف كانت الخدمة؟</div>' +
      '<p class="falk-sub" style="margin-bottom:10px;text-align:center">قيّم تجربتك مع الدعم، وتقدر تكتب ملاحظة قصيرة.</p>' +
      '<div class="falk-stars" id="falkStars" role="radiogroup" aria-label="التقييم">' +
        [1, 2, 3, 4, 5].map(function (n) {
          return '<button type="button" class="falk-star" data-star="' + n + '" aria-label="' + n + ' نجوم">★</button>';
        }).join('') +
      '</div>' +
      '<textarea id="falkRateNote" class="falk-rate-note" maxlength="500" placeholder="ملاحظة اختيارية..."></textarea>' +
      '<div class="falk-err" id="falkRateErr" style="text-align:center"></div>' +
      '<div class="falk-list" style="margin-top:10px">' +
        '<button type="button" class="primary" id="falkSendRate">إرسال التقييم</button>' +
        '<button type="button" class="soft" id="falkNewChat">فتح محادثة جديدة</button>' +
        '<button type="button" class="soft" id="falkCloseChat">إغلاق</button>' +
      '</div>';

    var selected = 0;
    closedBox.querySelectorAll('.falk-star').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selected = Number(btn.dataset.star);
        closedBox.querySelectorAll('.falk-star').forEach(function (s) {
          s.classList.toggle('on', Number(s.dataset.star) <= selected);
        });
      });
    });

    bindClosedActions();
    document.getElementById('falkSendRate').onclick = async function () {
      var err = document.getElementById('falkRateErr');
      if (!selected) { err.textContent = 'اختر عدد النجوم أول.'; return; }
      var btn = document.getElementById('falkSendRate');
      btn.disabled = true;
      err.textContent = '';
      try {
        var res = await fetch('/api/support/rate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: deviceId(),
            threadId: closedThreadId,
            rating: selected,
            note: (document.getElementById('falkRateNote').value || '').trim()
          })
        });
        var data = await res.json();
        if (!data || !data.ok) throw new Error((data && data.message) || 'فشل حفظ التقييم');
        saveStoreNow({ ratedThreadId: closedThreadId });
        renderClosed(list, true);
      } catch (e) {
        btn.disabled = false;
        err.textContent = e.message || 'ما قدرنا نحفظ التقييم';
      }
    };
  }

  function setTypingVisible(on) {
    var box = document.getElementById('falkSupportMsgs');
    if (!box) return;
    var el = document.getElementById('falkTyping');
    if (on) {
      if (!el) {
        el = document.createElement('div');
        el.id = 'falkTyping';
        el.className = 'falk-typing';
        el.setAttribute('aria-label', 'الدعم يكتب');
        el.innerHTML = '<span></span><span></span><span></span>';
      }
      box.appendChild(el);
      scrollMsgs(box);
    } else if (el) {
      el.remove();
    }
  }

  var typingTimer = null;
  function notifyTyping() {
    if (!state.threadId || state.step !== 'chat') return;
    if (typingTimer) return;
    typingTimer = setTimeout(function () { typingTimer = null; }, 900);
    fetch('/api/support/typing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: deviceId(), threadId: state.threadId })
    }).catch(function () {});
  }

  async function pull(append) {
    if (!state.threadId) return;
    try {
      var url = '/api/support/messages?deviceId=' + encodeURIComponent(deviceId()) +
        '&threadId=' + encodeURIComponent(state.threadId) +
        (append && state.lastId && state.step === 'chat' ? '&afterId=' + state.lastId : '');
      var res = await fetch(url);
      var data = await res.json();
      if (!data || !data.ok) return;

      var list = data.messages || [];

      if (data.status === 'closed') {
        setTypingVisible(false);
        if (state.open && (state.step === 'chat' || state.step === 'closed')) {
          if (state.step !== 'closed') renderClosed(list, !!data.rated);
        } else if (!state.open) {
          showToast();
          setUnread(1);
        }
        return;
      }

      var newStaff = list.filter(function (m) {
        return m.sender === 'staff' && m.id > state.lastSeenStaffId;
      });

      if (state.open && state.step === 'chat') {
        if (!append) renderMessages(list, false);
        else if (list.length) renderMessages(list, true);
        setTypingVisible(data.typing === 'staff');
        if (newStaff.length) {
          state.lastSeenStaffId = Math.max.apply(null, newStaff.map(function (m) { return m.id; }).concat([state.lastSeenStaffId]));
          saveStore({ lastSeenStaffId: state.lastSeenStaffId });
          setUnread(0);
        }
      } else if (state.step !== 'closed') {
        list.forEach(function (m) { if (m.id > state.lastId) state.lastId = m.id; });
        if (newStaff.length) {
          setUnread(newStaff.length);
          showToast('وصلك رد من الدعم — اضغط للفتح');
          saveStore({ lastId: state.lastId, threadId: state.threadId });
        }
      }
    } catch (e) {}
  }

  function ensurePolling() {
    if (state.polling) clearInterval(state.polling);
    // أسرع داخل المحادثة، أهدأ وهي مخفية
      var ms = (state.open && state.step === 'chat') ? 1200 : 4000;
    state.polling = setInterval(function () {
      var next = (state.open && state.step === 'chat') ? 1200 : 4000;
      if (state._pollMs !== next) {
        state._pollMs = next;
        ensurePolling();
        return;
      }
      pull(true);
    }, ms);
    state._pollMs = ms;
  }

  input.addEventListener('input', notifyTyping);

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || !state.threadId || state.step !== 'chat') return;
    input.value = '';
    setTypingVisible(false);

    var box = document.getElementById('falkSupportMsgs');
    appendBubble(box, { sender: 'user', body: text, _temp: true });
    scrollMsgs(box);

    try {
      var res = await fetch('/api/support/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: deviceId(), threadId: state.threadId, body: text })
      });
      var data = await res.json();
      if (!data || !data.ok) {
        var bad = box && box.querySelector('[data-temp="1"]');
        if (bad) bad.remove();
        return;
      }
      renderMessages([data.message], true);
      // سحب فوري لأي رد جاهز
      pull(true);
    } catch (err) {
      var gone = box && box.querySelector('[data-temp="1"]');
      if (gone) gone.remove();
    }
  });

  fileInput.addEventListener('change', async function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file || !state.threadId || state.step !== 'chat') return;
    if (file.size > 4 * 1024 * 1024) {
      alert('حجم الصورة كبير. الحد الأقصى 4 ميجا.');
      return;
    }

    var box = document.getElementById('falkSupportMsgs');
    var previewUrl = URL.createObjectURL(file);
    appendBubble(box, { sender: 'user', kind: 'image', imageUrl: previewUrl, _temp: true });
    scrollMsgs(box);

    var fd = new FormData();
    fd.append('image', file);
    fd.append('deviceId', deviceId());
    fd.append('threadId', state.threadId);
    try {
      var res = await fetch('/api/support/upload', { method: 'POST', body: fd });
      var data = await res.json();
      var temp = box && box.querySelector('[data-temp="1"]');
      if (!data || !data.ok) {
        if (temp) temp.remove();
        alert((data && data.message) || 'ما قدرنا نرفع الصورة');
        return;
      }
      if (temp) temp.remove();
      URL.revokeObjectURL(previewUrl);
      renderMessages([data.message], true);
    } catch (e) {
      var gone = box && box.querySelector('[data-temp="1"]');
      if (gone) gone.remove();
      alert('فشل رفع الصورة');
    }
  });

  refreshAuthState();
  if (state.threadId && state.registered) {
    ensurePolling();
  } else if (state.threadId && !state.registered) {
    // بعد تسجيل الخروج نبدأ من الصفر (مو من محادثة الجهاز القديمة)
    state.threadId = null;
    state.lastId = 0;
    saveStoreNow({ threadId: null, lastId: 0 });
  } else {
    fetch('/api/support/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: deviceId() })
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (!data || !data.ok) return;
      refreshAuthState();
      if (state.registered && data.accountEmail) state.email = data.accountEmail;
      state.whatsapp = ((data.settings && data.settings.support_whatsapp) || '').replace(/\D/g, '');
      state.note = (data.settings && data.settings.support_note) || '';
      // زائر مو مسجّل → لا نربط محادثة الجهاز القديمة تلقائيًا
      if (state.registered && data.thread && data.thread.id) {
        state.threadId = data.thread.id;
        if (data.thread.visitorName) state.name = data.thread.visitorName;
        if (data.thread.topic) state.topic = { id: data.thread.topic, label: data.thread.topicLabel || data.thread.topic };
        ensurePolling();
      }
    }).catch(function () {});
  }
})();
