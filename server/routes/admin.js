const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { requireStaff, publicConfig, authClient, adminEmails } = require('../lib/admin-auth');
const { uploadImage, publicUrl } = require('../lib/chat-upload');
const typing = require('../lib/typing');

const { parseShortcuts } = require('../lib/chat-shortcuts');
const SETTINGS_KEYS = ['support_whatsapp', 'support_note', 'chat_shortcuts'];
const requireAny = requireStaff(['admin', 'support']);
const requireAdminOnly = requireStaff(['admin']);

function fail(res, status, error, message) {
  return res.status(status).json({ ok: false, error, message });
}

function limiter(max) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'rate', message: 'محاولات كثيرة. انتظر شوي.' }
  });
}

function normalizeCode(s) {
  return String(s || '').trim().toUpperCase().replace(/\s+/g, '');
}

function makeSerialCode() {
  const part = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `FIRSBI-${part()}-${part()}`;
}

function accountStatus(row) {
  if (!row.email) return 'empty';
  if (row.onboarded_at) return 'ready';
  return 'activated';
}

const FOLLOWUP_DAYS = 30;

function startOfDayMs(d) {
  const x = new Date(d);
  if (Number.isNaN(x.getTime())) return null;
  return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
}

/** يوم التفعيل = 30، اليوم الثاني = 29، … بعد 30 يوم تنتهي المتابعة */
function followUpFrom(accountAt) {
  if (!accountAt) {
    return { daysLeft: null, expired: true, activatedAt: null, inWindow: false };
  }
  const start = startOfDayMs(accountAt);
  const today = startOfDayMs(new Date());
  if (start == null || today == null) {
    return { daysLeft: null, expired: true, activatedAt: accountAt, inWindow: false };
  }
  const elapsed = Math.floor((today - start) / (24 * 60 * 60 * 1000));
  const daysLeft = FOLLOWUP_DAYS - elapsed;
  return {
    daysLeft: Math.max(0, daysLeft),
    expired: daysLeft <= 0,
    activatedAt: accountAt,
    inWindow: daysLeft > 0
  };
}

function mapSerial(row, deviceCount) {
  return {
    code: row.code,
    type: row.type || 'normal',
    maxUses: row.max_uses == null ? null : Number(row.max_uses),
    disabled: !!row.disabled,
    email: row.email || null,
    storeName: row.store_name || null,
    accountAt: row.account_at || null,
    onboardedAt: row.onboarded_at || null,
    createdAt: row.created_at || null,
    deviceCount: deviceCount || 0,
    status: row.disabled ? 'disabled' : accountStatus(row)
  };
}

function mapMessage(m) {
  const kind = m.kind === 'image'
    ? 'image'
    : (m.kind === 'phone_request' ? 'phone_request' : 'text');
  return {
    id: m.id,
    sender: m.sender,
    body: m.body,
    kind,
    imageUrl: m.image_url || null,
    at: m.created_at,
    staffEmail: m.staff_email || null
  };
}

function createAdminRouter() {
  const router = express.Router();

  router.get('/config', (_req, res) => {
    const cfg = publicConfig();
    if (!cfg.supabaseUrl || !cfg.publishableKey) {
      return fail(res, 503, 'config', 'مفاتيح Supabase غير مكتملة.');
    }
    return res.json({ ok: true, ...cfg });
  });

  router.get('/me', requireAny, async (req, res) => {
    let openChats = 0;
    try { openChats = await db.countOpenThreads(); } catch (e) {}
    res.json({
      ok: true,
      email: req.staff.email,
      name: req.staff.name,
      role: req.staff.role,
      openChats
    });
  });

  router.get('/stats', requireAdminOnly, limiter(120), async (_req, res) => {
    try {
      const serials = await db.listSerials();
      const counts = await db.countDevicesBySerial();
      let totalDevices = 0;
      Object.values(counts).forEach((n) => { totalDevices += n; });

      let openChats = 0;
      try { openChats = await db.countOpenThreads(); } catch (e) {}

      const now = Date.now();
      const onlineNow = serials.filter((s) => {
        if (!s.email || !s.last_seen_at) return false;
        return (now - new Date(s.last_seen_at).getTime()) <= 5 * 60 * 1000;
      }).length;

      return res.json({
        ok: true,
        stats: {
          serials: serials.length,
          unused: serials.filter((s) => !s.email && !s.disabled).length,
          accounts: serials.filter((s) => s.email).length,
          onboarded: serials.filter((s) => s.onboarded_at).length,
          disabled: serials.filter((s) => s.disabled).length,
          devices: totalDevices,
          openChats,
          onlineNow
        }
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نجيب الإحصائيات.');
    }
  });

  router.get('/serials', requireAny, limiter(60), async (_req, res) => {
    try {
      const serials = await db.listSerials();
      const counts = await db.countDevicesBySerial();
      return res.json({
        ok: true,
        serials: serials.map((row) => mapSerial(row, counts[row.code] || 0))
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نجيب السيريالات.');
    }
  });

  // الموظف والأدمن يقدرون يضيفون سيريال؛ الإيقاف يبقى للأدمن فقط
  router.post('/serials', requireAny, limiter(30), async (req, res) => {
    try {
      let code = normalizeCode(req.body?.code);
      if (!code) code = makeSerialCode();
      if (!/^[A-Z0-9-]{6,40}$/.test(code)) {
        return fail(res, 400, 'code', 'صيغة السيريال غير مناسبة.');
      }
      const maxUsesRaw = req.body?.maxUses;
      const maxUses = maxUsesRaw === null || maxUsesRaw === '' || maxUsesRaw === undefined
        ? 2
        : Number(maxUsesRaw);
      if (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 20) {
        return fail(res, 400, 'max', 'عدد الأجهزة لازم بين 1 و 20.');
      }
      if (await db.getSerial(code)) {
        return fail(res, 409, 'exists', 'هذا السيريال موجود من قبل.');
      }
      const row = await db.ensureSerial(code, { type: 'normal', max_uses: maxUses, disabled: false });
      return res.json({ ok: true, serial: mapSerial(row, 0) });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نضيف السيريال.');
    }
  });

  router.patch('/serials/:code', requireAdminOnly, limiter(40), async (req, res) => {
    try {
      const code = normalizeCode(req.params.code);
      const row = await db.getSerial(code);
      if (!row) return fail(res, 404, 'missing', 'السيريال غير موجود.');
      const patch = {};
      if (typeof req.body?.disabled === 'boolean') patch.disabled = req.body.disabled;
      if (req.body?.maxUses !== undefined) {
        const maxUses = Number(req.body.maxUses);
        if (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 20) {
          return fail(res, 400, 'max', 'عدد الأجهزة لازم بين 1 و 20.');
        }
        patch.max_uses = maxUses;
      }
      if (!Object.keys(patch).length) return fail(res, 400, 'empty', 'ما في شي يتحدّث.');
      const updated = await db.updateSerial(code, patch);
      const counts = await db.countDevicesBySerial();
      return res.json({ ok: true, serial: mapSerial(updated, counts[code] || 0) });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نحدّث السيريال.');
    }
  });

  router.get('/accounts', requireAny, limiter(60), async (_req, res) => {
    try {
      const serials = await db.listSerials();
      const counts = await db.countDevicesBySerial();
      const accounts = serials
        .filter((s) => s.email)
        .map((row) => {
          const fu = followUpFrom(row.account_at);
          return {
            email: row.email,
            serial: row.code,
            type: row.type || 'normal',
            storeName: row.store_name || null,
            accountAt: row.account_at || null,
            onboardedAt: row.onboarded_at || null,
            deviceCount: counts[row.code] || 0,
            disabled: !!row.disabled,
            status: row.disabled ? 'disabled' : accountStatus(row),
            followUpDays: fu.daysLeft,
            followUpExpired: fu.expired,
            followUpActive: fu.inWindow,
            social: {
              snapchat: row.snapchat || null,
              instagram: row.instagram || null,
              tiktok: row.tiktok || null
            }
          };
        })
        .sort((a, b) => {
          // أولوية: داخل نافذة المتابعة، الأكثر أيامًا أول (أحدث تفعيل)
          if (a.followUpActive !== b.followUpActive) return a.followUpActive ? -1 : 1;
          const da = a.followUpDays == null ? -1 : a.followUpDays;
          const dbv = b.followUpDays == null ? -1 : b.followUpDays;
          if (da !== dbv) return dbv - da;
          return String(b.accountAt || '').localeCompare(String(a.accountAt || ''));
        });
      return res.json({ ok: true, followUpDays: FOLLOWUP_DAYS, accounts });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نجيب الحسابات.');
    }
  });

  router.get('/activity', requireAny, limiter(60), async (_req, res) => {
    try {
      const serials = await db.listSerials();
      const now = Date.now();
      const ACTIVE_MS = 5 * 60 * 1000;
      const DAY_MS = 24 * 60 * 60 * 1000;

      const rows = serials
        .filter((s) => s.email)
        .map((row) => {
          const lastSeen = row.last_seen_at ? new Date(row.last_seen_at).getTime() : 0;
          const activeSeconds = Number(row.active_seconds) || 0;
          const online = lastSeen > 0 && (now - lastSeen) <= ACTIVE_MS;
          const seenToday = lastSeen > 0 && (now - lastSeen) <= DAY_MS;
          const fu = followUpFrom(row.account_at);
          return {
            email: row.email,
            serial: row.code,
            storeName: row.store_name || null,
            lastSeenAt: row.last_seen_at || null,
            activeSeconds,
            activeHours: Math.round((activeSeconds / 3600) * 10) / 10,
            online,
            seenToday,
            accountAt: row.account_at || null,
            followUpDays: fu.daysLeft,
            followUpExpired: fu.expired,
            followUpActive: fu.inWindow
          };
        })
        .sort((a, b) => {
          if (a.online !== b.online) return a.online ? -1 : 1;
          return String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || ''));
        });

      const summary = {
        onlineNow: rows.filter((r) => r.online).length,
        activeToday: rows.filter((r) => r.seenToday).length,
        accounts: rows.length,
        followUpNow: rows.filter((r) => r.followUpActive).length,
        totalHours: Math.round((rows.reduce((n, r) => n + r.activeSeconds, 0) / 3600) * 10) / 10
      };

      return res.json({ ok: true, summary, activity: rows });
    } catch (err) {
      console.error(err);
      const msg = String(err && (err.message || err) || '');
      if (/last_seen_at|active_seconds|column/i.test(msg)) {
        return fail(res, 500, 'schema', 'نفّذ server/sql/add-activity-cols.sql في Supabase');
      }
      return fail(res, 500, 'server', 'ما قدرنا نجيب النشاط.');
    }
  });

  router.get('/settings', requireAdminOnly, limiter(60), async (_req, res) => {
    try {
      const rows = await db.getSettings(SETTINGS_KEYS);
      return res.json({
        ok: true,
        settings: {
          support_whatsapp: rows.support_whatsapp || '',
          support_note: rows.support_note || ''
        }
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نجيب الإعدادات.');
    }
  });

  router.put('/settings', requireAdminOnly, limiter(20), async (req, res) => {
    try {
      const next = {
        support_whatsapp: String(req.body?.support_whatsapp || '').trim().slice(0, 40),
        support_note: String(req.body?.support_note || '').trim().slice(0, 280)
      };
      if (next.support_whatsapp && !/^\+?\d{8,15}$/.test(next.support_whatsapp.replace(/\s/g, ''))) {
        return fail(res, 400, 'whatsapp', 'رقم الواتساب غير صحيح. مثال: 9665xxxxxxx');
      }
      await db.setSettings(next);
      return res.json({ ok: true, settings: next });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نحفظ الإعدادات.');
    }
  });

  // ===== staff =====
  router.get('/staff', requireAdminOnly, limiter(40), async (_req, res) => {
    try {
      const envAdmins = adminEmails().map((email) => ({
        email,
        name: 'مدير النظام',
        role: 'admin',
        active: true,
        source: 'env'
      }));
      const rows = await db.listStaff();
      const dbStaff = rows.map((r) => ({
        email: r.email,
        name: r.name,
        role: r.role,
        active: !!r.active,
        source: 'db',
        createdAt: r.created_at
      }));
      return res.json({ ok: true, staff: [...envAdmins, ...dbStaff] });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'schema', 'جدول الموظفين ناقص. نفّذ server/sql/admin.sql');
    }
  });

  router.post('/staff', requireAdminOnly, limiter(20), async (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const name = String(req.body?.name || '').trim().slice(0, 60);
      const role = req.body?.role === 'admin' ? 'admin' : 'support';
      const password = String(req.body?.password || '');

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return fail(res, 400, 'email', 'الإيميل غير صحيح.');
      }
      if (!name) return fail(res, 400, 'name', 'اكتب اسم الموظف.');
      if (password && (password.length < 8 || password.length > 72)) {
        return fail(res, 400, 'password', 'كلمة المرور من 8 إلى 72 حرف.');
      }

      if (password) {
        const { error } = await authClient().auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { name, role }
        });
        if (error && !/already|registered|exists/i.test(String(error.message || ''))) {
          return fail(res, 400, 'auth', error.message || 'ما قدرنا ننشئ حساب الدخول.');
        }
      }

      const row = await db.upsertStaff({
        email,
        name,
        role,
        active: true
      });
      return res.json({
        ok: true,
        staff: {
          email: row.email,
          name: row.name,
          role: row.role,
          active: !!row.active,
          source: 'db'
        }
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نضيف الموظف.');
    }
  });

  router.patch('/staff/:email', requireAdminOnly, limiter(30), async (req, res) => {
    try {
      const email = String(req.params.email || '').trim().toLowerCase();
      if (adminEmails().includes(email)) {
        return fail(res, 400, 'env', 'مدراء .env ما يتعدّلون من هنا.');
      }
      const patch = {};
      if (typeof req.body?.active === 'boolean') patch.active = req.body.active;
      if (req.body?.name) patch.name = String(req.body.name).trim().slice(0, 60);
      if (req.body?.role === 'admin' || req.body?.role === 'support') patch.role = req.body.role;
      if (!Object.keys(patch).length) return fail(res, 400, 'empty', 'ما في شي يتحدّث.');
      const row = await db.updateStaff(email, patch);
      return res.json({
        ok: true,
        staff: {
          email: row.email,
          name: row.name,
          role: row.role,
          active: !!row.active,
          source: 'db'
        }
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نحدّث الموظف.');
    }
  });

  // ===== chat =====
  router.get('/chat/threads', requireAny, limiter(300), async (_req, res) => {
    try {
      const threads = await db.listThreads();
      // المتابعة مربوطة بالحساب (إيميل مفعّل)، مو بالجهاز
      let byEmail = {};
      try {
        const serials = await db.listSerials();
        serials.forEach((s) => {
          if (!s.email || !s.account_at) return;
          byEmail[String(s.email).toLowerCase()] = followUpFrom(s.account_at);
        });
      } catch (e) {}

      return res.json({
        ok: true,
        threads: threads.map((t) => {
          const email = t.user_email ? String(t.user_email).toLowerCase() : '';
          const fu = email && byEmail[email] ? byEmail[email] : null;
          const activated = !!(fu && fu.activatedAt);
          return {
            id: t.id,
            deviceId: t.device_id,
            userEmail: t.user_email || null,
            visitorName: t.visitor_name || null,
            topic: t.topic || null,
            topicLabel: t.topic_label || null,
            status: t.status,
            lastMessageAt: t.last_message_at,
            createdAt: t.created_at,
            activated,
            accountAt: fu ? fu.activatedAt : null,
            followUpDays: fu ? fu.daysLeft : null,
            followUpExpired: fu ? fu.expired : null,
            followUpActive: fu ? fu.inWindow : false
          };
        })
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'schema', 'جداول الشات ناقصة. نفّذ server/sql/admin.sql');
    }
  });

  router.get('/chat/threads/:id/messages', requireAny, limiter(600), async (req, res) => {
    try {
      const thread = await db.getThread(req.params.id);
      if (!thread) return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      const afterId = req.query.afterId ? Number(req.query.afterId) : null;
      const messages = await db.listMessages(thread.id, afterId);
      return res.json({
        ok: true,
        thread: {
          id: thread.id,
          userEmail: thread.user_email || null,
          status: thread.status,
          deviceId: thread.device_id
        },
        typing: typing.getTyping(thread.id, 'staff'),
        messages: messages.map(mapMessage)
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نجيب الرسائل.');
    }
  });

  router.post('/chat/threads/:id/typing', requireAny, limiter(120), async (req, res) => {
    try {
      const thread = await db.getThread(req.params.id);
      if (!thread) return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      if (thread.status === 'open') typing.setTyping(thread.id, 'staff');
      return res.json({ ok: true });
    } catch (err) {
      return fail(res, 500, 'server', 'صار خلل مؤقت.');
    }
  });

  router.get('/chat/shortcuts', requireAny, limiter(60), async (_req, res) => {
    try {
      const rows = await db.getSettings(['chat_shortcuts']);
      return res.json({ ok: true, shortcuts: parseShortcuts(rows.chat_shortcuts) });
    } catch (err) {
      console.error(err);
      return res.json({ ok: true, shortcuts: parseShortcuts(null) });
    }
  });

  router.put('/chat/shortcuts', requireAny, limiter(20), async (req, res) => {
    try {
      const shortcuts = parseShortcuts(req.body?.shortcuts);
      await db.setSettings({ chat_shortcuts: JSON.stringify(shortcuts) });
      return res.json({ ok: true, shortcuts });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نحفظ الاختصارات.');
    }
  });

  router.post('/chat/threads/:id/messages', requireAny, limiter(80), async (req, res) => {
    try {
      const body = String(req.body?.body || '').trim().slice(0, 1000);
      if (!body) return fail(res, 400, 'empty', 'اكتب الرد أول.');
      const kind = req.body?.kind === 'phone_request' ? 'phone_request' : 'text';
      const thread = await db.getThread(req.params.id);
      if (!thread) return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      if (thread.status !== 'open') {
        return fail(res, 409, 'closed', 'المحادثة مقفلة.');
      }
      typing.clearTyping(thread.id, 'staff');
      const message = await db.addMessage({
        threadId: thread.id,
        sender: 'staff',
        body,
        kind,
        staffEmail: req.staff.email
      });
      return res.json({ ok: true, message: mapMessage(message) });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نرسل الرد.');
    }
  });

  router.post('/chat/threads/:id/close', requireAny, limiter(40), async (req, res) => {
    try {
      const thread = await db.getThread(req.params.id);
      if (!thread) return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      const fields = { status: 'closed' };
      try { fields.closed_by = req.staff.email; } catch (e) {}
      const updated = await db.updateThread(thread.id, fields);
      return res.json({ ok: true, thread: { id: updated.id, status: updated.status } });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نقفّل المحادثة.');
    }
  });

  router.get('/ratings', requireAny, limiter(60), async (_req, res) => {
    try {
      const rows = await db.listRatings();
      const ratings = rows.map((r) => ({
        id: r.id,
        threadId: r.thread_id,
        rating: Number(r.rating) || 0,
        note: r.note || '',
        staffEmail: r.staff_email || null,
        visitorName: r.visitor_name || null,
        userEmail: r.user_email || null,
        at: r.created_at
      }));
      const count = ratings.length;
      const avg = count
        ? Math.round((ratings.reduce((n, r) => n + r.rating, 0) / count) * 10) / 10
        : 0;
      return res.json({ ok: true, summary: { count, avg }, ratings });
    } catch (err) {
      console.error(err);
      const msg = String(err && (err.message || err) || '');
      if (/chat_ratings|relation|schema|column/i.test(msg)) {
        return fail(res, 500, 'schema', 'نفّذ server/sql/chat-ratings.sql في Supabase');
      }
      return fail(res, 500, 'server', 'ما قدرنا نجيب التقييمات.');
    }
  });

  router.post('/chat/threads/:id/reopen', requireAny, limiter(40), async (req, res) => {
    try {
      const thread = await db.getThread(req.params.id);
      if (!thread) return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      if (thread.status === 'open') {
        return res.json({ ok: true, thread: { id: thread.id, status: 'open' } });
      }
      // جهاز واحد = محادثة مفتوحة واحدة → نقفل أي مفتوحة ثانية على نفس الجهاز
      const existingOpen = await db.getOpenThreadByDevice(thread.device_id);
      if (existingOpen && existingOpen.id !== thread.id) {
        await db.updateThread(existingOpen.id, { status: 'closed' });
      }
      const updated = await db.updateThread(thread.id, {
        status: 'open',
        last_message_at: new Date().toISOString()
      });
      return res.json({ ok: true, thread: { id: updated.id, status: updated.status } });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نعيد فتح المحادثة.');
    }
  });

  router.delete('/chat/threads/:id', requireAny, limiter(40), async (req, res) => {
    try {
      const thread = await db.getThread(req.params.id);
      if (!thread) return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      await db.deleteThread(thread.id);
      typing.clearTyping(thread.id, 'staff');
      typing.clearTyping(thread.id, 'user');
      return res.json({ ok: true, deleted: true, id: thread.id });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نحذف المحادثة.');
    }
  });

  router.post('/chat/threads/:id/upload', requireAny, limiter(20), (req, res) => {
    uploadImage(req, res, async (err) => {
      try {
        if (err) return fail(res, 400, 'upload', err.message || 'ما قدرنا نرفع الصورة.');
        if (!req.file) return fail(res, 400, 'file', 'اختر صورة أول.');
        const thread = await db.getThread(req.params.id);
        if (!thread) return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
        if (thread.status !== 'open') return fail(res, 409, 'closed', 'المحادثة مقفلة.');

        const imageUrl = publicUrl(req.file.filename);
        const message = await db.addMessage({
          threadId: thread.id,
          sender: 'staff',
          body: 'صورة',
          kind: 'image',
          imageUrl,
          staffEmail: req.staff.email
        });
        return res.json({ ok: true, message: mapMessage(message) });
      } catch (e) {
        console.error(e);
        const msg = String(e.message || e);
        if (/kind|image_url|column/i.test(msg)) {
          return fail(res, 500, 'schema', 'نفّذ server/sql/chat-images.sql في Supabase');
        }
        return fail(res, 500, 'server', 'ما قدرنا نرفع الصورة.');
      }
    });
  });

  return router;
}

module.exports = { createAdminRouter };
