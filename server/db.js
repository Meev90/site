const { createClient } = require('@supabase/supabase-js');

const rawUrl = String(process.env.SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
const key = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

if (!rawUrl || !key) {
  throw new Error('حط SUPABASE_URL و SUPABASE_SECRET_KEY في ملف .env');
}

const supabase = createClient(rawUrl, key, {
  auth: { persistSession: false, autoRefreshToken: false }
});

async function getSerial(code) {
  const { data, error } = await supabase
    .from('serials')
    .select('*')
    .eq('code', code)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getSerialByEmail(email) {
  const { data, error } = await supabase
    .from('serials')
    .select('*')
    .eq('email', email)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function findByDevice(deviceId) {
  const { data, error } = await supabase
    .from('devices')
    .select('device_id, attached_at, serial_code, serials(*)')
    .eq('device_id', deviceId)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data || !data.serials) return null;
  const row = data.serials;
  return {
    serial: row.code || data.serial_code,
    type: row.type || 'normal',
    email: row.email || null,
    onboarded: row.onboarded_at != null,
    at: data.attached_at
  };
}

async function listDevices(serialCode) {
  const { data, error } = await supabase
    .from('devices')
    .select('device_id, attached_at')
    .eq('serial_code', serialCode);
  if (error) throw error;
  return data || [];
}

async function listDeviceActivationMap() {
  const { data, error } = await supabase
    .from('devices')
    .select('device_id, serials(email, account_at)');
  if (error) throw error;
  const byDevice = {};
  (data || []).forEach((row) => {
    if (!row || !row.device_id || !row.serials) return;
    byDevice[row.device_id] = {
      email: row.serials.email || null,
      accountAt: row.serials.account_at || null
    };
  });
  return byDevice;
}

async function ensureSerial(code, fields) {
  const existing = await getSerial(code);
  if (existing) return existing;
  const { data, error } = await supabase
    .from('serials')
    .insert({ code, ...fields })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function updateSerial(code, fields) {
  const { data, error } = await supabase
    .from('serials')
    .update(fields)
    .eq('code', code)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function touchPresence(code, seconds) {
  const row = await getSerial(code);
  if (!row) return null;
  const add = Math.max(0, Math.min(180, Number(seconds) || 0));
  const prev = Number(row.active_seconds) || 0;
  return updateSerial(code, {
    last_seen_at: new Date().toISOString(),
    active_seconds: prev + add
  });
}

async function attachDevice(serialCode, deviceId) {
  const { error } = await supabase
    .from('devices')
    .upsert(
      { serial_code: serialCode, device_id: deviceId, attached_at: new Date().toISOString() },
      { onConflict: 'serial_code,device_id', ignoreDuplicates: true }
    );
  if (error) throw error;
}

function maxUsesFor(row) {
  if (row.type === 'admin') return null;
  if (row.max_uses === null || row.max_uses === undefined) return 2;
  return Number(row.max_uses);
}

async function canAddDevice(row, deviceId) {
  const devices = await listDevices(row.code);
  if (devices.find((d) => d.device_id === deviceId)) return { ok: true, already: true };
  const maxUses = maxUsesFor(row);
  if (maxUses !== null && devices.length >= maxUses) {
    return {
      ok: false,
      error: 'used',
      message: 'هذا الحساب اكتمل تفعيله على أقصى عدد أجهزة. جرّب نفس المتصفح اللي فعّلت منه قبل.'
    };
  }
  return { ok: true, already: false };
}

async function listSerials() {
  const { data, error } = await supabase
    .from('serials')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

async function countDevicesBySerial() {
  const { data, error } = await supabase
    .from('devices')
    .select('serial_code');
  if (error) throw error;
  const counts = {};
  (data || []).forEach((row) => {
    counts[row.serial_code] = (counts[row.serial_code] || 0) + 1;
  });
  return counts;
}

async function getSettings(keys) {
  const { data, error } = await supabase
    .from('app_settings')
    .select('key, value')
    .in('key', keys);
  if (error) throw error;
  const out = {};
  (data || []).forEach((row) => { out[row.key] = row.value; });
  return out;
}

async function setSettings(map) {
  const rows = Object.entries(map).map(([key, value]) => ({
    key,
    value: value == null ? '' : String(value),
    updated_at: new Date().toISOString()
  }));
  const { error } = await supabase
    .from('app_settings')
    .upsert(rows, { onConflict: 'key' });
  if (error) throw error;
}

async function getStaff(email) {
  const { data, error } = await supabase
    .from('staff')
    .select('*')
    .eq('email', String(email || '').toLowerCase())
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function listStaff() {
  const { data, error } = await supabase
    .from('staff')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

async function upsertStaff(row) {
  const { data, error } = await supabase
    .from('staff')
    .upsert(row, { onConflict: 'email' })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function updateStaff(email, fields) {
  const { data, error } = await supabase
    .from('staff')
    .update(fields)
    .eq('email', String(email || '').toLowerCase())
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function getOpenThreadByDevice(deviceId) {
  const { data, error } = await supabase
    .from('chat_threads')
    .select('*')
    .eq('device_id', deviceId)
    .eq('status', 'open')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function getLastClosedThreadByDevice(deviceId) {
  const { data, error } = await supabase
    .from('chat_threads')
    .select('*')
    .eq('device_id', deviceId)
    .eq('status', 'closed')
    .order('last_message_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function createThread({ deviceId, userEmail, visitorName, topic, topicLabel }) {
  const { data, error } = await supabase
    .from('chat_threads')
    .insert({
      device_id: deviceId,
      user_email: userEmail || null,
      visitor_name: visitorName || null,
      topic: topic || null,
      topic_label: topicLabel || null,
      status: 'open',
      last_message_at: new Date().toISOString()
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function getThread(id) {
  const { data, error } = await supabase
    .from('chat_threads')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function listThreads() {
  const { data, error } = await supabase
    .from('chat_threads')
    .select('*')
    .order('last_message_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data || [];
}

async function updateThread(id, fields) {
  const { data, error } = await supabase
    .from('chat_threads')
    .update(fields)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function deleteThread(id) {
  // الرسائل تنحذف تلقائيًا بسبب ON DELETE CASCADE
  const { error } = await supabase
    .from('chat_threads')
    .delete()
    .eq('id', id);
  if (error) throw error;
  return true;
}

async function listMessages(threadId, afterId) {
  let q = supabase
    .from('chat_messages')
    .select('*')
    .eq('thread_id', threadId)
    .order('id', { ascending: true })
    .limit(200);
  if (afterId) q = q.gt('id', afterId);
  const { data, error } = await q;
  if (error) throw error;
  return data || [];
}

async function addMessage({ threadId, sender, body, staffEmail, kind, imageUrl }) {
  const safeKind = kind === 'image'
    ? 'image'
    : (kind === 'phone_request' ? 'phone_request' : 'text');
  const row = {
    thread_id: threadId,
    sender,
    body: body || (safeKind === 'image' ? 'صورة' : ''),
    staff_email: staffEmail || null,
    kind: safeKind,
    image_url: imageUrl || null
  };
  const { data, error } = await supabase
    .from('chat_messages')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  await updateThread(threadId, { last_message_at: new Date().toISOString() });
  return data;
}

async function countOpenThreads() {
  const { count, error } = await supabase
    .from('chat_threads')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'open');
  if (error) throw error;
  return count || 0;
}

async function getRatingByThread(threadId) {
  const { data, error } = await supabase
    .from('chat_ratings')
    .select('*')
    .eq('thread_id', threadId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function createRating({ threadId, deviceId, rating, note, staffEmail, visitorName, userEmail }) {
  const { data, error } = await supabase
    .from('chat_ratings')
    .insert({
      thread_id: threadId,
      device_id: deviceId,
      rating: Number(rating),
      note: note || null,
      staff_email: staffEmail || null,
      visitor_name: visitorName || null,
      user_email: userEmail || null
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

async function listRatings() {
  const { data, error } = await supabase
    .from('chat_ratings')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw error;
  return data || [];
}

async function lastStaffEmail(threadId) {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('staff_email')
    .eq('thread_id', threadId)
    .eq('sender', 'staff')
    .not('staff_email', 'is', null)
    .neq('staff_email', 'system')
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data && data.staff_email) || null;
}

module.exports = {
  getSerial,
  getSerialByEmail,
  findByDevice,
  listDevices,
  listDeviceActivationMap,
  listSerials,
  countDevicesBySerial,
  ensureSerial,
  updateSerial,
  touchPresence,
  attachDevice,
  canAddDevice,
  getSettings,
  setSettings,
  getStaff,
  listStaff,
  upsertStaff,
  updateStaff,
  getOpenThreadByDevice,
  getLastClosedThreadByDevice,
  createThread,
  getThread,
  listThreads,
  updateThread,
  deleteThread,
  listMessages,
  addMessage,
  countOpenThreads,
  getRatingByThread,
  createRating,
  listRatings,
  lastStaffEmail
};
