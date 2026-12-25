/**
 * Validates and sanitizes LLM JSON responses and blocks forbidden promises or PII leaks.
 */

const ALLOWED_LANGUAGES = new Set(['en', 'hi', 'hinglish', 'ta']);
const ALLOWED_OUTCOMES = new Set([
  'PENDING',
  'RETRY_SCHEDULED',
  'ADDRESS_UPDATED',
  'PREPAID_SELECTED',
  'RTO_CONFIRMED',
  'HUMAN_TAKEOVER',
  'OPTED_OUT',
]);
const ALLOWED_SLOTS = new Set(['morning', 'afternoon', 'evening']);

const FORBIDDEN_PROMISE_PATTERNS = [
  /\b(?:i|we)\s+(?:(?:will|can|would|'ll|'re|are\s+(?:happy|glad|able)\s+to)\s+)?(?:also\s+)?(?:offer|give|provide|approve|issue|apply|grant|process)\s+(?:you\s+)?(?:a\s+)?(?:\d+%\s+)?(?:refund|discount|coupon|cashback|compensation|free\s+delivery|waiver?|voucher)\b/i,
  /\b(?:giving|offering|granting|providing)\s+(?:you\s+)?(?:a\s+)?(?:\d+%\s+)?(?:discount|refund|coupon|cashback|free\s+delivery)\b/i,
  /\b\d+%\s*(?:off|discount)\s+(?:is\s+)?(?:applied|approved|guaranteed|for\s+you)\b/i,
  /(हम आपको छूट|हम रिफंड देंगे|छूट दे सकते हैं|முழு தள்ளுபடி தருகிறோம்)/i,
];

function stripPiiFromReply(text) {
  return String(text || '')
    .replace(/(\+?91[\s-]?)?[6-9]\d{9}\b/g, '[redacted]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[redacted]')
    .trim();
}

function hasForbiddenPromise(text) {
  return FORBIDDEN_PROMISE_PATTERNS.some((re) => re.test(String(text || '')));
}

function safeNoPromiseReply(language = 'en') {
  switch (language) {
    case 'hi':
      return 'माफ़ कीजिए, मैं कोई छूट, रिफंड या मुफ़्त डिलीवरी का वादा नहीं कर सकता। क्या आप दोबारा डिलीवरी शेड्यूल करना चाहते हैं या ऑर्डर वापस करना चाहते हैं?';
    case 'hinglish':
      return 'Maaf kijiye, main koi discount, refund ya free delivery promise nahi kar sakta. Kya aap re-attempt schedule karna chahte hain ya order return (RTO) karwana chahte hain?';
    case 'ta':
      return 'மன்னிக்கவும், தள்ளுபடி, ரீஃபண்ட் அல்லது இலவச டெலிவரி வழங்க நான் உறுதியளிக்க முடியாது. மீண்டும் டெலிவரி செய்ய வேண்டுமா அல்லது ஆர்டரை திருப்பி அனுப்ப வேண்டுமா?';
    default:
      return 'I am sorry, I cannot promise any discount, refund, or compensation. Would you like to schedule a re-attempt or return the order?';
  }
}

function parseJsonStrict(rawText) {
  if (!rawText) return null;
  if (typeof rawText === 'object') return rawText;
  const str = String(rawText).trim();
  try {
    return JSON.parse(str);
  } catch {
    // Handle models that wrap JSON in ```json ... ```
    const match = str.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (match) {
      return JSON.parse(match[1].trim());
    }
    const braceStart = str.indexOf('{');
    const braceEnd = str.lastIndexOf('}');
    if (braceStart !== -1 && braceEnd > braceStart) {
      return JSON.parse(str.slice(braceStart, braceEnd + 1));
    }
    throw new Error('Response is not valid JSON');
  }
}

function validateLlmResponse(raw, fallbackLanguage = 'en') {
  const obj = parseJsonStrict(raw);
  if (!obj || typeof obj !== 'object') {
    return { valid: false, error: 'LLM output must be a JSON object' };
  }

  const language = ALLOWED_LANGUAGES.has(String(obj.language || '').toLowerCase())
    ? String(obj.language).toLowerCase()
    : fallbackLanguage;

  const outcome = ALLOWED_OUTCOMES.has(String(obj.outcome || '').toUpperCase())
    ? String(obj.outcome).toUpperCase()
    : 'PENDING';

  const extracted = obj.extracted_data && typeof obj.extracted_data === 'object' ? obj.extracted_data : {};
  const slotRaw = extracted.time_slot ? String(extracted.time_slot).toLowerCase() : null;

  let reply = stripPiiFromReply(obj.reply || '');
  let guardrailTriggered = false;
  if (!reply) {
    return { valid: false, error: 'LLM output missing reply text' };
  }
  if (hasForbiddenPromise(reply)) {
    reply = safeNoPromiseReply(language);
    guardrailTriggered = true;
  }

  return {
    valid: true,
    guardrailTriggered,
    data: {
      language,
      intent: String(obj.intent || 'UNKNOWN').toUpperCase(),
      confidence: typeof obj.confidence === 'number' ? Math.max(0, Math.min(1, obj.confidence)) : 0.7,
      outcome,
      extractedData: {
        deliveryDate: extracted.delivery_date || null,
        dayOffset: extracted.day_offset !== null && extracted.day_offset !== undefined && !Number.isNaN(Number(extracted.day_offset))
          ? Number(extracted.day_offset)
          : null,
        slot: ALLOWED_SLOTS.has(slotRaw) ? slotRaw : null,
        pincode: extracted.pincode ? String(extracted.pincode).trim() : null,
        landmark: extracted.landmark ? String(extracted.landmark).trim() : null,
        line1: extracted.address ? String(extracted.address).trim() : null,
      },
      missingFields: Array.isArray(obj.missing_fields) ? obj.missing_fields : [],
      requiresConfirmation: obj.requires_confirmation !== false,
      reply,
    },
  };
}

module.exports = {
  validateLlmResponse,
  hasForbiddenPromise,
  safeNoPromiseReply,
  stripPiiFromReply,
};
