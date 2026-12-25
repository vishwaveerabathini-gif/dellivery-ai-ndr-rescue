/**
 * Detects customer message language: 'en' | 'hi' | 'hinglish' | 'ta'.
 * Preserves current language for neutral tokens like "STOP", "OK", digits, or pincodes.
 */

const DEVANAGARI_RE = /[\u0900-\u097F]/;
const TAMIL_RE = /[\u0B80-\u0BFF]/;

const HINGLISH_KEYWORDS = [
  'haan', 'han', 'nahi', 'nai', 'nhi', 'kal', 'parso', 'aaj', 'subah', 'dopahar', 'dopeher',
  'shaam', 'sham', 'baje', 'theek', 'thik', 'sahi', 'hai', 'hoon', 'hun', 'ho', 'kya', 'kyun',
  'karo', 'kar', 'bhej', 'bhejo', 'bhejna', 'band', 'chahiye', 'nahi chahiye', 'wapas', 'le jao',
  'ghar', 'pe', 'par', 'ke paas', 'paas', 'galat', 'mera', 'maine', 'mujhe', 'abhi', 'phir',
  'toh', 'do', 'du', 'dijiye', 'accha', 'bekaar', 'pagal', 'dimaag', 'khao', 'mat', 'jeeta',
  'batao', 'lunga', 'lungi', 'sakta', 'saktha', 'mera', 'aur', 'lekin', 'tha', 'raha', 'rahe',
  'aana', 'aaja', 'aajao', 'kardo', 'chhod', 'de', 'diya', 'order hi nahi', 'pehle', 'baad',
];

const NEUTRAL_ONLY_RE = /^[\s\d.,!?@#$%^&*()_+\-={}[\]:;"'<>/\\|~`]+$|^stop$/i;

function detectLanguage(text, fallbackLanguage = 'en') {
  const cleaned = String(text || '').trim();
  const safeFallback = ['en', 'hi', 'hinglish', 'ta'].includes(fallbackLanguage) ? fallbackLanguage : 'en';

  if (!cleaned || NEUTRAL_ONLY_RE.test(cleaned)) {
    return safeFallback;
  }

  // Script detection has highest confidence
  if (TAMIL_RE.test(cleaned)) return 'ta';
  if (DEVANAGARI_RE.test(cleaned)) return 'hi';

  const lower = cleaned.toLowerCase();
  const words = lower.split(/[^a-z0-9']+/).filter(Boolean);

  let hinglishHits = 0;
  for (const kw of HINGLISH_KEYWORDS) {
    if (kw.includes(' ')) {
      if (lower.includes(kw)) hinglishHits += 2;
    } else if (words.includes(kw)) {
      hinglishHits += 1;
    }
  }

  // A single clear Hinglish word alongside short messages or 2+ hits confirms Hinglish
  if (hinglishHits >= 2 || (hinglishHits === 1 && words.length <= 5)) {
    return 'hinglish';
  }

  // Keep existing Hinglish if customer only sent a short correction like "Sorry, 411021 hai" (caught above) or "411021"
  if (/^\s*(sorry[, ]*)?\d{5,6}\s*$/i.test(cleaned)) {
    return safeFallback;
  }

  return 'en';
}

module.exports = { detectLanguage };
