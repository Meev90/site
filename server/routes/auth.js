const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { makePinHash, verifyPin } = require('../lib/pin');
const {
  normalizeSerial,
  normalizeEmail,
  isValidEmail,
  isValidPin,
  isValidDeviceId,
  cleanHandle
} = require('../lib/validate');

const ADMIN_SERIAL = String(process.env.ADMIN_SERIAL || '').trim().toUpperCase();

function fail(res, status, error, message) {
  return res.status(status).json({ ok: false, error, message });
}

function limiter(max) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      ok: false,
      error: 'rate',
      message: 'حاولت مرات كثيرة. انتظر شوي وجرّب مرة ثانية.'
    }
  });
}

async function bindAccount(serial, email, pin, deviceId, existing) {
  let row = existing;

  if (row.email) {
    if (normalizeEmail(row.email) !== email) {
      return { error: ['used', 'هذا السيريال مرتبط بحساب ثاني. إذا هذا حسابك، سجّل دخولك بالإيميل والرقم السري.'] };
    }
    if (!verifyPin(pin, row.pin_salt, row.pin_hash)) {
      return { error: ['pin', 'كلمة مرورك خاطئة ، تأكد منه وجرب مرة ثانية.'] };
    }
    const slot = await db.canAddDevice(row, deviceId);
    if (!slot.ok) return { error: [slot.error, slot.message] };
  } else {
    const packed = makePinHash(pin);
    row = await db.updateSerial(serial, {
      email,
      pin_salt: packed.salt,
      pin_hash: packed.hash,
      account_at: new Date().toISOString()
    });
  }

  await db.attachDevice(serial, deviceId);
  return { row };
}

function createAuthRouter() {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, db: 'supabase' });
  });

  router.post('/status', limiter(60), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      if (!isValidDeviceId(deviceId)) {
        return res.status(400).json({ ok: false, activated: false, error: 'device' });
      }
      const found = await db.findByDevice(deviceId);
      if (!found) return res.json({ ok: true, activated: false });
      return res.json({
        ok: true,
        activated: true,
        needsAccount: !found.email,
        onboarded: !!found.onboarded,
        type: found.type,
        email: found.email,
        serialHint: found.serial.slice(0, 4) + '••••'
      });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ ok: false, activated: false, error: 'server' });
    }
  });

  router.post('/activate', limiter(20), async (req, res) => {
    try {
      const serial = normalizeSerial(req.body?.serial);
      const email = normalizeEmail(req.body?.email);
      const pin = String(req.body?.pin || '');
      const deviceId = String(req.body?.deviceId || '');

      if (!serial) return fail(res, 400, 'empty', 'اكتب رقم السيريال أول.');
      if (!isValidEmail(email)) return fail(res, 400, 'email', 'تأكد من الإيميل، شكله مو صحيح.');
      if (!isValidPin(pin)) return fail(res, 400, 'pin', 'الرقم السري لازم يكون ٦ أرقام فقط.');
      if (!isValidDeviceId(deviceId)) {
        return fail(res, 400, 'device', 'ما قدرنا نتعرّف على الجهاز. حدّث الصفحة وجرّب.');
      }

      const emailOwner = await db.getSerialByEmail(email);
      const isAdmin = ADMIN_SERIAL && serial === ADMIN_SERIAL;

      let row = isAdmin
        ? await db.ensureSerial(serial, { type: 'admin', max_uses: null })
        : await db.getSerial(serial);

      if (!row) {
        return fail(res, 400, 'invalid', 'ما قدرنا نلقى هذا الكود، تأكد منه وجرّب مرة ثانية.');
      }

      if (row.disabled) {
        return fail(res, 403, 'disabled', 'هذا السيريال موقف حاليًا. تواصل مع الدعم.');
      }

      if (isAdmin && row.type !== 'admin') {
        row = await db.updateSerial(serial, { type: 'admin', max_uses: null });
      }

      if (emailOwner && emailOwner.code !== serial) {
        return fail(res, 409, 'email_used', 'هذا الإيميل مرتبط بحساب ثاني. سجّل دخولك منه أو استخدم إيميل مختلف.');
      }

      const result = await bindAccount(serial, email, pin, deviceId, row);
      if (result.error) {
        const [code, message] = result.error;
        const status = code === 'pin' ? 400 : 409;
        return fail(res, status, code, message);
      }

      return res.json({
        ok: true,
        type: result.row.type || (isAdmin ? 'admin' : 'normal'),
        email,
        onboarded: !!result.row.onboarded_at,
        message: row.email ? 'تم تسجيل الدخول' : (isAdmin ? 'تم التفعيل' : 'تم إنشاء الحساب وتفعيل المسار')
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'صار خلل مؤقت. جرّب مرة ثانية.');
    }
  });

  router.post('/login', limiter(30), async (req, res) => {
    try {
      const email = normalizeEmail(req.body?.email);
      const pin = String(req.body?.pin || '');
      const deviceId = String(req.body?.deviceId || '');

      if (!isValidEmail(email)) return fail(res, 400, 'email', 'تأكد من الإيميل، شكله مو صحيح.');
      if (!isValidPin(pin)) return fail(res, 400, 'pin', 'كلمة المرور لازم تكون 6 أرقام فقط.');
      if (!isValidDeviceId(deviceId)) {
        return fail(res, 400, 'device', 'ما قدرنا نتعرّف على الجهاز. حدّث الصفحة وجرّب.');
      }

      const row = await db.getSerialByEmail(email);
      if (!row) {
        return fail(res, 400, 'invalid', 'ما لقينا حساب بهذا الإيميل. تأكد منه أو فعّل حساب جديد.');
      }
      if (!verifyPin(pin, row.pin_salt, row.pin_hash)) {
        return fail(res, 400, 'pin', 'كلمة مرورك خاطئة ، تأكد منه وجرب مرة ثانية.');
      }

      const slot = await db.canAddDevice(row, deviceId);
      if (!slot.ok) return fail(res, 409, slot.error, slot.message);
      await db.attachDevice(row.code, deviceId);

      return res.json({
        ok: true,
        type: row.type || 'normal',
        email,
        onboarded: !!row.onboarded_at,
        serialHint: row.code.slice(0, 4) + '••••',
        message: 'تم تسجيل الدخول'
      });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'صار خلل مؤقت. جرّب مرة ثانية.');
    }
  });

  router.post('/presence', limiter(120), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      const seconds = Math.max(0, Math.min(180, Number(req.body?.seconds) || 60));
      if (!isValidDeviceId(deviceId)) {
        return fail(res, 400, 'device', 'ما قدرنا نتعرّف على الجهاز.');
      }
      const found = await db.findByDevice(deviceId);
      if (!found || !found.email) return res.json({ ok: true, tracked: false });
      try {
        await db.touchPresence(found.serial, seconds);
      } catch (err) {
        const msg = String(err && (err.message || err) || '');
        if (/last_seen_at|active_seconds|column/i.test(msg)) {
          return fail(res, 500, 'schema', 'نفّذ server/sql/add-activity-cols.sql في Supabase');
        }
        throw err;
      }
      return res.json({ ok: true, tracked: true });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'صار خلل مؤقت.');
    }
  });

  router.post('/onboarding', limiter(20), async (req, res) => {
    try {
      const deviceId = String(req.body?.deviceId || '');
      if (!isValidDeviceId(deviceId)) {
        return fail(res, 400, 'device', 'ما قدرنا نتعرّف على الجهاز. حدّث الصفحة وجرّب.');
      }

      const found = await db.findByDevice(deviceId);
      if (!found) return fail(res, 401, 'auth', 'لازم تكون مفعّل أول.');

      const social = req.body?.social || {};
      const handles = req.body?.handles || {};
      const storeName = String(req.body?.storeName || '').trim().slice(0, 80) || null;

      try {
        await db.updateSerial(found.serial, {
          store_name: storeName,
          snapchat: social.snapchat === 'yes' ? cleanHandle(handles.snapchat) : null,
          instagram: social.instagram === 'yes' ? cleanHandle(handles.instagram) : null,
          tiktok: social.tiktok === 'yes' ? cleanHandle(handles.tiktok) : null,
          onboarded_at: new Date().toISOString()
        });
      } catch (err) {
        const msg = String(err && (err.message || err.details || err) || '');
        if (/onboarded_at|store_name|snapchat|instagram|tiktok|column/i.test(msg)) {
          console.error('أعمدة onboarding ناقصة في Supabase. نفّذ server/sql/add-onboarding-cols.sql');
          return fail(
            res,
            500,
            'schema',
            'جدول الحسابات ناقصه أعمدة. نفّذ ملف SQL الخاص بالـ onboarding في Supabase ثم جرّب.'
          );
        }
        throw err;
      }

      return res.json({ ok: true, onboarded: true });
    } catch (err) {
      console.error(err);
      return fail(res, 500, 'server', 'صار خلل مؤقت. جرّب مرة ثانية.');
    }
  });

  return router;
}

module.exports = { createAuthRouter };
