/** حالة الكتابة المؤقتة في الذاكرة (threadId -> { side, at }) */
const store = new Map();
const TTL_MS = 2800;

function setTyping(threadId, side) {
  const id = String(threadId || '');
  if (!id || (side !== 'user' && side !== 'staff')) return;
  store.set(id, { side, at: Date.now() });
}

function getTyping(threadId, forSide) {
  const id = String(threadId || '');
  const row = store.get(id);
  if (!row) return null;
  if (Date.now() - row.at > TTL_MS) {
    store.delete(id);
    return null;
  }
  // لا نعرض للشخص نفسه إنه يكتب
  if (forSide && row.side === forSide) return null;
  return row.side;
}

function clearTyping(threadId, side) {
  const id = String(threadId || '');
  const row = store.get(id);
  if (row && (!side || row.side === side)) store.delete(id);
}

module.exports = { setTyping, getTyping, clearTyping };
