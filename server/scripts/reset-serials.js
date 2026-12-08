/* مسح كل السيريالات/الأجهزة والحسابات، ثم إنشاء سيريال الأدمن الجديد */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const db = require('../db');
const { createClient } = require('@supabase/supabase-js');

const rawUrl = String(process.env.SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const supabase = createClient(rawUrl, key, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const ADMIN_CODE = String(process.env.ADMIN_SERIAL || 'FirsBi-admin-9090!@')
  .trim()
  .toUpperCase()
  .replace(/\s+/g, '');

async function wipeAll(table) {
  // شرط دائم: يحذف كل الصفوف عبر PostgREST
  let q = supabase.from(table).delete();
  if (table === 'chat_messages' || table === 'devices') q = q.gte('id', 0);
  else if (table === 'chat_threads') q = q.neq('id', '00000000-0000-0000-0000-000000000000');
  else if (table === 'serials') q = q.neq('code', '');
  else q = q.not('id', 'is', null);
  const { error } = await q;
  if (error) throw error;
}

async function main() {
  console.log('مسح المحادثات...');
  await wipeAll('chat_messages');
  await wipeAll('chat_threads');

  console.log('مسح الأجهزة والسيريالات/الحسابات...');
  await wipeAll('devices');
  await wipeAll('serials');

  console.log('إنشاء سيريال الأدمن:', ADMIN_CODE);
  const row = await db.ensureSerial(ADMIN_CODE, {
    type: 'admin',
    max_uses: null,
    disabled: false
  });

  const serials = await db.listSerials();
  console.log('تم. عدد السيريالات الآن:', serials.length);
  console.log('الأدمن:', row.code, '/', row.type);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
