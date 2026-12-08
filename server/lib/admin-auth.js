const { createClient } = require('@supabase/supabase-js');
const db = require('../db');

const rawUrl = String(process.env.SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const secret = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const publishable = String(process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();

function adminEmails() {
  return String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function authClient() {
  if (!rawUrl || !secret) throw new Error('missing_supabase');
  return createClient(rawUrl, secret, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function publicConfig() {
  return {
    supabaseUrl: rawUrl,
    publishableKey: publishable
  };
}

async function resolveStaff(email) {
  const normalized = String(email || '').toLowerCase();
  if (!normalized) return null;

  if (adminEmails().includes(normalized)) {
    return { email: normalized, name: 'مدير النظام', role: 'admin', active: true, source: 'env' };
  }

  try {
    const row = await db.getStaff(normalized);
    if (row && row.active !== false) {
      return {
        email: row.email,
        name: row.name || row.email,
        role: row.role === 'admin' ? 'admin' : 'support',
        active: true,
        source: 'db'
      };
    }
  } catch (err) {
    // جدول الموظفين قد يكون غير منشأ بعد
  }
  return null;
}

function requireStaff(allowedRoles) {
  const roles = Array.isArray(allowedRoles) && allowedRoles.length
    ? allowedRoles
    : ['admin', 'support'];

  return async function staffGuard(req, res, next) {
    try {
      const header = String(req.headers.authorization || '');
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      if (!token) {
        return res.status(401).json({ ok: false, error: 'auth', message: 'سجّل دخولك أول.' });
      }

      if (!adminEmails().length) {
        // لا نمنع بالكامل إذا فيه موظفين في الجدول
      }

      const { data, error } = await authClient().auth.getUser(token);
      if (error || !data || !data.user || !data.user.email) {
        return res.status(401).json({ ok: false, error: 'auth', message: 'الجلسة منتهية. سجّل دخولك مرة ثانية.' });
      }

      const email = String(data.user.email).toLowerCase();
      const staff = await resolveStaff(email);
      if (!staff) {
        return res.status(403).json({ ok: false, error: 'forbidden', message: 'هذا الحساب مو مصرّح له بالدخول.' });
      }
      if (!roles.includes(staff.role)) {
        return res.status(403).json({ ok: false, error: 'forbidden', message: 'ما عندك صلاحية لهالقسم.' });
      }

      req.staff = staff;
      req.admin = staff; // توافق مع المسارات القديمة
      next();
    } catch (err) {
      console.error(err);
      return res.status(500).json({ ok: false, error: 'server', message: 'صار خلل مؤقت.' });
    }
  };
}

const requireAdmin = requireStaff(['admin', 'support']);

module.exports = {
  requireAdmin,
  requireStaff,
  publicConfig,
  adminEmails,
  authClient,
  resolveStaff
};
