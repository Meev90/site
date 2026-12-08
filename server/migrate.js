const fs = require('fs');
const path = require('path');
const db = require('./db');
const { normalizeEmail } = require('./lib/validate');

const DATA_FILE = path.join(__dirname, 'data', 'serials.json');

/** ترحيل لمرة واحدة من الملف المحلي القديم إلى Supabase */
async function migrateLocalIfNeeded() {
  if (!fs.existsSync(DATA_FILE)) return;

  let local;
  try {
    local = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (e) {
    return;
  }

  for (const [code, row] of Object.entries(local.serials || {})) {
    try {
      await db.ensureSerial(code, {
        type: row.type || 'normal',
        max_uses: row.type === 'admin' ? null : (row.maxUses ?? 2)
      });

      if (row.email && row.pinSalt && row.pinHash) {
        const current = await db.getSerial(code);
        if (current && !current.email) {
          await db.updateSerial(code, {
            email: normalizeEmail(row.email),
            pin_salt: row.pinSalt,
            pin_hash: row.pinHash,
            account_at: row.accountAt || new Date().toISOString()
          });
        }
      }

      for (const d of row.devices || []) {
        if (d && d.deviceId) await db.attachDevice(code, d.deviceId);
      }
    } catch (err) {
      console.warn('ترحيل جزئي فشل لـ', code, err.message || err);
    }
  }
}

module.exports = { migrateLocalIfNeeded };
