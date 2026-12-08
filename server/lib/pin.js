const crypto = require('crypto');

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 64).toString('hex');
}

function makePinHash(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: hashPin(pin, salt) };
}

function verifyPin(pin, salt, hash) {
  if (!salt || !hash) return false;
  const next = hashPin(pin, salt);
  try {
    return crypto.timingSafeEqual(Buffer.from(next, 'hex'), Buffer.from(hash, 'hex'));
  } catch (e) {
    return false;
  }
}

module.exports = { makePinHash, verifyPin };
