const path = require('path');
const express = require('express');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { createAuthRouter } = require('./routes/auth');
const { createAdminRouter } = require('./routes/admin');
const { createSupportRouter } = require('./routes/support');
const { migrateLocalIfNeeded } = require('./migrate');

const ROOT = path.join(__dirname, '..');
const PAGES = path.join(ROOT, 'pages');
const ASSETS = path.join(ROOT, 'assets');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_SERIAL = String(process.env.ADMIN_SERIAL || '').trim();

function isBlockedPath(urlPath) {
  const p = String(urlPath || '').toLowerCase().split('?')[0];
  const blocked = [
    '/server',
    '/node_modules',
    '/pages',
    '/assets',
    '/.env',
    '/.git',
    '/.cursor',
    '/package.json',
    '/package-lock.json',
    '/.gitignore'
  ];
  return blocked.some((b) => p === b || p.startsWith(b + '/') || p.startsWith(b + '.'));
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use((req, res, next) => {
  if (isBlockedPath(req.path)) return res.status(404).end();
  next();
});

app.use(express.json({ limit: '32kb' }));
app.use('/api', createAuthRouter());
app.use('/api/admin', createAdminRouter());
app.use('/api/support', createSupportRouter());

const staticOpts = {
  dotfiles: 'deny',
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store');
    } else if (/\.(png|jpg|jpeg|webp|svg|ico|woff2?|otf|ttf)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'public, max-age=604800');
    }
  }
};

app.use(express.static(ASSETS, staticOpts));
app.use(express.static(PAGES, { ...staticOpts, extensions: ['html'], index: 'index.html' }));

// مسارات الأدمن صريحة عشان ما تطلع صفحة فاضية على الاستضافة
app.get(['/admin', '/admin/'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(PAGES, 'admin', 'index.html'));
});
app.get('/admin/login', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(PAGES, 'admin', 'login.html'));
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'not_found' });
  }
  // لا نرجع HTML لملفات ثابتة ناقصة (يكسر JS/CSS ويطلع صفحة بيضا)
  if (/\.(js|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf)$/i.test(req.path)) {
    return res.status(404).type('text/plain').send('not found');
  }
  res.status(404).sendFile(path.join(PAGES, 'index.html'));
});

migrateLocalIfNeeded()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`FirsBi → http://localhost:${PORT}`);
      console.log('قاعدة البيانات: Supabase');
      if (!ADMIN_SERIAL) console.log('تنبيه: ADMIN_SERIAL غير معرّف في .env');
    });
  })
  .catch((err) => {
    console.error('فشل تشغيل السيرفر:', err);
    process.exit(1);
  });
