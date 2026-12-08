const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { uploadImage, publicUrl } = require('../lib/chat-upload');
const typing = require('../lib/typing');

function fail(res, status, error, message) {
  return res.status(status).json({ ok: false, error, message });
}

function limiter(max) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'rate', message: 'حاولت مرات كثيرة. انتظر شوي.' }
  });
}

function isValidDeviceId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(id);
}

function isValidEmail(s) {
  const email = String(s || '');
  return email.length >= 6 && email.length <= 254 &&
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
}

function cleanBody(s) {
  return String(s || '').trim().slice(0, 1000);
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

function mapThread(thread) {
  return {
    id: thread.id,
    status: thread.status,
    userEmail: thread.user_email || null,
    visitorName: thread.visitor_name || null,
    topic: thread.topic || null,
    topicLabel: thread.topic_label || null
  };
}

function createSupportRouter() {
  const router = express.Router();

  router.get('/settings', limiter(60), async (_req, res) => {
    try {
      const rows = await db.getSettings(['support_whatsapp', 'support_note']);
      return res.json({
        ok: true,
        settings: {
          support_whatsapp: rows.support_whatsapp || '',
          support_note: rows.support_note || ''
        }
      });
    } catch (err) {
      return res.json({ ok: true, settings: { support_whatsapp: '', support_note: '' } });
    }
  });

  router.post('/session', limiter(60), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      if (!isValidDeviceId(deviceId)) {
        return fail(res, 400, 'device', 'ما قدرنا نتعرّف على الجهاز.');
      }

      // الحساب على الجهاز ≠ جلسة مسجّلة. الجلسة يحددها الفرونت عبر falkActivation
      let accountEmail = null;
      try {
        const found = await db.findByDevice(deviceId);
        if (found && found.email) accountEmail = found.email;
      } catch (e) {}

      let settings = { support_whatsapp: '', support_note: '' };
      try {
        const rows = await db.getSettings(['support_whatsapp', 'support_note']);
        settings = {
          support_whatsapp: rows.support_whatsapp || '',
          support_note: rows.support_note || ''
        };
      } catch (e) {}

      const open = await db.getOpenThreadByDevice(deviceId);
      let pendingClose = null;
      if (!open) {
        try {
          const closed = await db.getLastClosedThreadByDevice(deviceId);
          // التقييم فقط إذا الدعم هو اللي قفل (مو المستخدم)
          const closedByStaff = !!(closed && closed.closed_by &&
            closed.closed_by !== 'user' && closed.closed_by !== 'user_replaced');
          if (closed && closedByStaff) {
            let rated = false;
            try { rated = !!(await db.getRatingByThread(closed.id)); } catch (e) {}
            if (!rated) pendingClose = { thread: mapThread(closed), rated: false };
          }
        } catch (e) {}
      }

      return res.json({
        ok: true,
        accountEmail,
        settings,
        thread: open ? mapThread(open) : null,
        pendingClose
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'صار خلل مؤقت.');
    }
  });

  router.post('/thread', limiter(40), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      if (!isValidDeviceId(deviceId)) {
        return fail(res, 400, 'device', 'ما قدرنا نتعرّف على الجهاز.');
      }

      const visitorName = String(req.body?.name || '').trim().slice(0, 60);
      let visitorEmail = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
      const topic = String(req.body?.topic || '').trim().slice(0, 40);
      const topicLabel = String(req.body?.topicLabel || '').trim().slice(0, 80);
      const loggedIn = !!req.body?.loggedIn;

      if (!visitorName || visitorName.length < 2) {
        return fail(res, 400, 'name', 'الاسم مطلوب.');
      }

      let accountEmail = null;
      try {
        const found = await db.findByDevice(deviceId);
        if (found && found.email) accountEmail = found.email;
      } catch (e) {}

      // مسجّل دخول فعليًا → نستخدم إيميل الحساب. زائر → لازم يكتب إيميله
      if (loggedIn && accountEmail) {
        visitorEmail = accountEmail;
      } else if (!isValidEmail(visitorEmail)) {
        return fail(res, 400, 'email', 'الإيميل مطلوب. تأكد منه.');
      }

      // كل اختيار قسم = محادثة جديدة (نقفل أي مفتوحة على الجهاز)
      const existingOpen = await db.getOpenThreadByDevice(deviceId);
      if (existingOpen) {
        try {
          await db.updateThread(existingOpen.id, { status: 'closed', closed_by: 'user_replaced' });
        } catch (e) {}
      }

      const thread = await db.createThread({
        deviceId,
        userEmail: visitorEmail,
        visitorName,
        topic,
        topicLabel
      });

      // ترحيب فوري قبل الرد عشان التسلسل أوضح
      if (topicLabel) {
        try {
          await db.addMessage({
            threadId: thread.id,
            sender: 'staff',
            body: `حياك الله ${visitorName} 👋\nاستفسارك عن: ${topicLabel}\nسيتم الرد عليك في أقرب وقت.`,
            staffEmail: 'system'
          });
        } catch (e) {}
      }

      return res.json({ ok: true, thread: mapThread(thread) });
    } catch (err) {
      console.error(err);
      const msg = String(err.message || err);
      if (/chat_threads|visitor_name|topic|relation|schema/i.test(msg)) {
        return fail(res, 500, 'schema', 'حدّث جداول الشات: نفّذ server/sql/chat-meta.sql');
      }
      return fail(res, 500, 'server', 'صار خلل مؤقت.');
    }
  });

  router.get('/messages', limiter(120), async (req, res) => {
    try {
      const deviceId = String(req.query.deviceId || '');
      const threadId = String(req.query.threadId || '');
      const afterId = req.query.afterId ? Number(req.query.afterId) : null;
      if (!isValidDeviceId(deviceId) || !threadId) {
        return fail(res, 400, 'input', 'بيانات ناقصة.');
      }

      const thread = await db.getThread(threadId);
      if (!thread || thread.device_id !== deviceId) {
        return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      }

      const messages = await db.listMessages(threadId, afterId);
      let rated = false;
      try {
        const rating = await db.getRatingByThread(threadId);
        rated = !!rating;
      } catch (e) {}
      return res.json({
        ok: true,
        status: thread.status,
        rated,
        thread: mapThread(thread),
        typing: typing.getTyping(threadId, 'user'),
        messages: messages.map(mapMessage)
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'صار خلل مؤقت.');
    }
  });

  router.post('/rate', limiter(20), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      const threadId = String(req.body?.threadId || '');
      const rating = Number(req.body?.rating);
      const note = String(req.body?.note || '').trim().slice(0, 500);
      if (!isValidDeviceId(deviceId) || !threadId) {
        return fail(res, 400, 'input', 'بيانات ناقصة.');
      }
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return fail(res, 400, 'rating', 'اختر تقييم من 1 إلى 5 نجوم.');
      }
      const thread = await db.getThread(threadId);
      if (!thread || thread.device_id !== deviceId) {
        return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      }
      if (thread.status !== 'closed') {
        return fail(res, 409, 'open', 'قيّم المحادثة بعد ما تتقفل.');
      }
      const existing = await db.getRatingByThread(threadId);
      if (existing) {
        return res.json({
          ok: true,
          already: true,
          rating: {
            id: existing.id,
            rating: existing.rating,
            note: existing.note || ''
          }
        });
      }
      let staffEmail = thread.closed_by || null;
      if (!staffEmail) {
        try { staffEmail = await db.lastStaffEmail(threadId); } catch (e) {}
      }
      const row = await db.createRating({
        threadId,
        deviceId,
        rating,
        note,
        staffEmail,
        visitorName: thread.visitor_name || null,
        userEmail: thread.user_email || null
      });
      return res.json({
        ok: true,
        rating: { id: row.id, rating: row.rating, note: row.note || '' }
      });
    } catch (err) {
      console.error(err);
      const msg = String(err && (err.message || err) || '');
      if (/chat_ratings|closed_by|relation|schema|column/i.test(msg)) {
        return fail(res, 500, 'schema', 'نفّذ server/sql/chat-ratings.sql في Supabase');
      }
      return fail(res, 500, 'server', 'ما قدرنا نحفظ التقييم.');
    }
  });

  router.post('/typing', limiter(120), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      const threadId = String(req.body?.threadId || '');
      if (!isValidDeviceId(deviceId) || !threadId) {
        return fail(res, 400, 'input', 'بيانات ناقصة.');
      }
      const thread = await db.getThread(threadId);
      if (!thread || thread.device_id !== deviceId) {
        return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      }
      if (thread.status === 'open') typing.setTyping(threadId, 'user');
      return res.json({ ok: true });
    } catch (err) {
      return fail(res, 500, 'server', 'صار خلل مؤقت.');
    }
  });

  router.post('/thread/close', limiter(30), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      const threadId = String(req.body?.threadId || '');
      if (!isValidDeviceId(deviceId) || !threadId) {
        return fail(res, 400, 'input', 'بيانات ناقصة.');
      }
      const thread = await db.getThread(threadId);
      if (!thread || thread.device_id !== deviceId) {
        return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      }
      const updated = await db.updateThread(thread.id, { status: 'closed', closed_by: 'user' });
      return res.json({ ok: true, thread: mapThread(updated) });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نقفّل المحادثة.');
    }
  });

  router.post('/thread/reopen', limiter(30), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      const threadId = String(req.body?.threadId || '');
      if (!isValidDeviceId(deviceId) || !threadId) {
        return fail(res, 400, 'input', 'بيانات ناقصة.');
      }
      const thread = await db.getThread(threadId);
      if (!thread || thread.device_id !== deviceId) {
        return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      }
      const updated = await db.updateThread(thread.id, {
        status: 'open',
        last_message_at: new Date().toISOString()
      });
      return res.json({ ok: true, thread: mapThread(updated) });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نعيد فتح المحادثة.');
    }
  });

  router.post('/messages', limiter(60), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      const threadId = String(req.body?.threadId || '');
      const body = cleanBody(req.body?.body);
      if (!isValidDeviceId(deviceId) || !threadId) {
        return fail(res, 400, 'input', 'بيانات ناقصة.');
      }
      if (!body) return fail(res, 400, 'empty', 'اكتب رسالتك أول.');

      const thread = await db.getThread(threadId);
      if (!thread || thread.device_id !== deviceId) {
        return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
      }
      if (thread.status !== 'open') {
        return fail(res, 409, 'closed', 'المحادثة مقفلة. افتح محادثة جديدة من الأيقونة.');
      }

      typing.clearTyping(threadId, 'user');
      const message = await db.addMessage({
        threadId,
        sender: 'user',
        body
      });
      return res.json({ ok: true, message: mapMessage(message) });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'ما قدرنا نرسل الرسالة.');
    }
  });

  router.post('/upload', limiter(20), (req, res) => {
    uploadImage(req, res, async (err) => {
      try {
        if (err) {
          return fail(res, 400, 'upload', err.message || 'ما قدرنا نرفع الصورة.');
        }
        const deviceId = String(req.body?.deviceId || '');
        const threadId = String(req.body?.threadId || '');
        if (!isValidDeviceId(deviceId) || !threadId) {
          return fail(res, 400, 'input', 'بيانات ناقصة.');
        }
        if (!req.file) return fail(res, 400, 'file', 'اختر صورة أول.');

        const thread = await db.getThread(threadId);
        if (!thread || thread.device_id !== deviceId) {
          return fail(res, 404, 'missing', 'المحادثة غير موجودة.');
        }
        if (thread.status !== 'open') {
          return fail(res, 409, 'closed', 'المحادثة مقفلة.');
        }

        const imageUrl = publicUrl(req.file.filename);
        const message = await db.addMessage({
          threadId,
          sender: 'user',
          body: 'صورة',
          kind: 'image',
          imageUrl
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

module.exports = { createSupportRouter };
