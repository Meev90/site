const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'assets', 'uploads', 'chat');

function ensureDir() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    ensureDir();
    cb(null, UPLOAD_DIR);
  },
  filename(_req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safe = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safe}`);
  }
});

function fileFilter(_req, file, cb) {
  if (!/^image\/(jpeg|png|webp|gif)$/i.test(file.mimetype || '')) {
    return cb(new Error('نوع الصورة غير مدعوم'));
  }
  cb(null, true);
}

const uploadImage = multer({
  storage,
  fileFilter,
  limits: { fileSize: 4 * 1024 * 1024 }
}).single('image');

function publicUrl(filename) {
  return `/uploads/chat/${filename}`;
}

module.exports = { uploadImage, publicUrl, UPLOAD_DIR, ensureDir };
