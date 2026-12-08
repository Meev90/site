function normalizeSerial(s) {
  return String(s || '').trim().toUpperCase().replace(/\s+/g, '');
}

function normalizeEmail(s) {
  return String(s || '').trim().toLowerCase();
}

function isValidEmail(s) {
  const email = String(s || '');
  if (email.length < 6 || email.length > 254 || email.includes('..')) return false;
  return /^[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(email);
}

function isValidPin(s) {
  return /^\d{6}$/.test(String(s || ''));
}

function isValidDeviceId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(id);
}

function cleanHandle(v) {
  const s = String(v || '').trim().slice(0, 80);
  return s || null;
}

module.exports = {
  normalizeSerial,
  normalizeEmail,
  isValidEmail,
  isValidPin,
  isValidDeviceId,
  cleanHandle
};
