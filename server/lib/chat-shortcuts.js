const DEFAULT_SHORTCUTS = [
  {
    id: 's1',
    label: 'جاري التحقق',
    text: 'لحظات من فضلك، جاري التحقق من التفاصيل ومراجعتها معك.',
    action: ''
  },
  {
    id: 's2',
    label: 'دقيقة مراجعة',
    text: 'أحتاج دقيقة بسيطة لمراجعة طلبك بدقة، خلك معي لو سمحت.',
    action: ''
  },
  {
    id: 's3',
    label: 'تفاصيل أكثر',
    text: 'عشان أقدر أخدمك بشكل أسرع، ممكن تزودني بتفاصيل اكثر لمشكلتك ؟',
    action: ''
  },
  {
    id: 's4',
    label: 'لقطة شاشة',
    text: 'لو أمكن ترسل لي لقطة شاشة (Screenshot) للمشكلة أو الرسالة اللي تظهر لك عشان توضح الصورة أكثر؟',
    action: ''
  },
  {
    id: 's5',
    label: 'اعتذار',
    text: 'نعتذر جداً عن هذي التجربة وعن أي إزعاج سببه لك الموضوع، وبنحلها معك بأسرع وقت إن شاء الله',
    action: ''
  },
  {
    id: 's6',
    label: 'رفع للفريق + جوال',
    text: 'تم رفع المشكلة للفريق المختص وقاعدين نشتغل عليها حالياً، وبنوافيك بالتحديثات أول بأول',
    action: 'phone_request'
  },
  {
    id: 's7',
    label: 'تطمن',
    text: 'حبيت أتطمن معك، هل تم حل المشكلة أو فيه أي استفسار ثاني حاب نساعدك فيه؟',
    action: ''
  },
  {
    id: 's8',
    label: 'سعدنا بالمساعدة',
    text: 'يسعدني جداً إننا قدرنا نساعدك! هل فيه أي شيء ثاني تحتاجه اليوم؟',
    action: ''
  },
  {
    id: 's9',
    label: 'شكرًا',
    text: 'شكراً لتواصلك معنا، ونتمنى لك يوماً سعيداً 🌟 إذا احتجت أي شيء مستقبلاً حنا بالخدمة دائماً.',
    action: ''
  }
];

function normalizeShortcut(raw, index) {
  const id = String(raw?.id || ('s' + (index + 1))).trim().slice(0, 40) || ('s' + (index + 1));
  const label = String(raw?.label || '').trim().slice(0, 40);
  const text = String(raw?.text || '').trim().slice(0, 1000);
  const action = raw?.action === 'phone_request' ? 'phone_request' : '';
  if (!label || !text) return null;
  return { id, label, text, action };
}

function parseShortcuts(raw) {
  let list = null;
  if (typeof raw === 'string' && raw.trim()) {
    try { list = JSON.parse(raw); } catch (e) { list = null; }
  } else if (Array.isArray(raw)) {
    list = raw;
  }
  if (!Array.isArray(list) || !list.length) return DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
  const out = list.map(normalizeShortcut).filter(Boolean);
  return out.length ? out : DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
}

module.exports = {
  DEFAULT_SHORTCUTS,
  parseShortcuts,
  normalizeShortcut
};
