const { resolveDayOffsetToIso, formatIsoDate } = require('../../utils/dateValidator');

/**
 * Extracts structured delivery fields from English, Hindi, Hinglish, and Tamil customer replies.
 */

function extractDayOffset(text) {
  const s = String(text || '').toLowerCase();

  // Order matters: check "day after tomorrow" / "parso" / "நாளை மறுநாள்" BEFORE "tomorrow" / "நாளை"!
  if (
    /\bday after tomorrow\b|\bparso\b|\bparson\b/.test(s) ||
    /परसों/.test(text) ||
    /நாளை\s*மறுநாள்/.test(text)
  ) {
    return 2;
  }
  if (/\btomorrow\b|\bkal\b/.test(s) || /कल/.test(text) || /நாளை/.test(text)) {
    return 1;
  }
  if (/\btoday\b|\baaj\b/.test(s) || /आज/.test(text) || /இன்று/.test(text)) {
    return 0;
  }

  const inDaysMatch = s.match(/\bin\s+(\d)\s+days?\b/);
  if (inDaysMatch) {
    const n = Number(inDaysMatch[1]);
    if (n >= 0 && n <= 3) return n;
  }

  return null;
}

function extractSlot(text) {
  const s = String(text || '').toLowerCase();
  if (/\bmorning\b|\bsubah\b|\bsubha\b/.test(s) || /सुबह/.test(text) || /காலை/.test(text)) {
    return 'morning';
  }
  if (/\bafternoon\b|\bdopahar\b|\bdopeher\b|\bdopher\b|\bnoon\b/.test(s) || /दोपहर/.test(text) || /மதியம்/.test(text)) {
    return 'afternoon';
  }
  if (/\bevening\b|\bshaam\b|\bsham\b|\bnight\b/.test(s) || /शाम/.test(text) || /மாலை/.test(text)) {
    return 'evening';
  }
  return null;
}

function extractExplicitDate(text) {
  const match = String(text || '').match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  return match ? match[1] : null;
}

function extractPincode(text) {
  // Match 5 or 6 digit standalone numbers (5-digit caught so TMS/validator rejects them properly!)
  const matches = String(text || '').match(/\b\d{5,6}\b/g);
  if (!matches || matches.length === 0) return null;
  // Prefer the last number mentioned if customer corrected themselves
  return matches[matches.length - 1];
}

const CONFIRM_OR_META_LINE_RE =
  /^\s*(?:yes|yep|yeah|ok|okay|sure|confirm|confirmed|correct|right|yes[,.\s]+correct|no|nope|wrong|incorrect|cancel|change|haan|han|ha|ji|ji\s+haan|haan\s+ji|sahi\s+hai|haan\s+sahi\s+hai|theek\s+hai|thik\s+hai|kar\s+do|kardo|nahi|nhi|galat\s+hai|sorry|maaf\s+kijiye|maaf\s+karna|thanks|thank\s+you|हाँ|हां|जी\s*हाँ|सही\s*है|हाँ[,.\s]+सही\s*है|ठीक\s*है|नहीं|गलत|मा[फ़फ]\s*(?:कीजिए|करें|करना)|क्षमा\s*कीजिए|धन्यवाद|ஆம்|ஆமாம்|சரி|ஆம்[,.\s]+சரி|உறுதி|இல்லை|தவறு|மன்னிக்கவும்|நன்றி)[.!।,\s]*$/i;

// Matches short apology/filler pincode-correction phrases once digits are stripped
// (e.g. "Sorry, hai", "Sorry, it is", "माफ़ कीजिए, है", "माफ कीजिए, पिनकोड है", "மன்னிக்கவும்,")
const APOLOGY_OR_PINCODE_ONLY_RE =
  /^\s*(?:sorry|excuse\s+me|oops|my\s+bad|maaf\s+kijiye|maaf\s+karna|मा[फ़फ]\s*(?:कीजिए|करें|करना)|क्षमा\s*कीजिए|மன்னிக்கவும்)?[\s,.:।\-]*(?:it\s+is|it'?s|the\s+(?:pin\s*code|pincode|pin)\s+is|correct\s+(?:pin\s*code|pincode|pin)\s+is|pin\s*code|pincode|pin|sahi\s+pin(?:code)?|hai|he|है|पिन\s*कोड|सही\s*पिन\s*कोड|பின்\s*கோடு|உள்ளது|ஆகும்|என்று)?[\s,.:।\-]*(?:hai|he|है|ஆகும்|உள்ளது)?[.!।,\s]*$/i;

function looksLikeAddressLine(part) {
  if (!part || part.length < 6) return false;
  if (CONFIRM_OR_META_LINE_RE.test(part)) return false;
  if (APOLOGY_OR_PINCODE_ONLY_RE.test(part)) return false;
  // Require a REAL street/house/building clue (NOT a bare comma, which appears in "Sorry, hai" or "माफ़ कीजिए, है"!)
  const hasAddressCue =
    /\d/.test(part) ||
    /\b(flat|house|h\.?no|plot|block|sector|apartment|apt|apartments|residency|enclave|colony|nagar|marg|road|rd|street|st|lane|gali|makaan|floor|tower|phase|extension|extn|society|vihar|chowk|bazar|bazaar|building|bldg|villa|palace|cross|main)\b/i.test(
      part
    ) ||
    /(फ्लैट|मकान|गली|सड़क|नगर|कॉलोनी|सेक्टर|अपार्टमेंट|மனை|வீடு|தெரு|சாலை|நகர்|பிளாட்|காலனி)/.test(part);
  return hasAddressCue;
}

function extractAddressParts(text) {
  const raw = String(text || '').trim();
  const pincode = extractPincode(raw);

  // Immediately skip confirmation/rejection/pure meta messages
  if (CONFIRM_OR_META_LINE_RE.test(raw)) {
    return { line1: null, landmark: null, pincode };
  }

  // Strip common multilingual lead-in phrases
  let cleaned = raw
    .replace(/^(the\s+)?address\s+is\s+wrong[.,!\s]*(it\s+is\s+)?/i, '')
    .replace(/^house\s*(?:no\.?|number)\s+(?:is\s+|was\s+)?missing[.,!\s]*(?:full\s+address\s*[:\-]?\s*)?/i, '')
    .replace(/^ghar\s+ka\s+number\s+missing\s+tha[.,!\s]*/i, '')
    .replace(/^(?:please\s+)?(?:change|update)\s+(?:my\s+|the\s+)?address\s+(?:to\s+)?[.,!:\s]*/i, '')
    .replace(/^wrong\s+address[.,!\s]*/i, '')
    .replace(/^address\s+galat\s+hai[.,!\s]*/i, '')
    .replace(/^pata\s+galat\s+hai[.,!\s]*/i, '')
    .replace(/^(गलत\s+पता|पता\s+गलत\s+है|सही\s+पता\s+है)[.,!।:\s]*/i, '')
    .replace(/^(முகவரி\s+தவறு|தவறான\s+முகவரி)[.,!:\s]*/i, '')
    .trim();

  // Extract landmark across all 4 languages
  let landmark = null;
  const nearMatch =
    cleaned.match(/(?:near|opposite|opp\.?|behind|beside|landmark\s*[:\-]?)\s+([^,.;\n]+?)(?=,|\s+(?:pin\s*code|pincode|pin)\b|\s+\d{5,6}\b|$)/i) ||
    cleaned.match(/([^,.;\n]+?)\s+(?:ke\s+paas|k\s+paas|ke\s+samne|के\s+पास|के\s+सामने|அருகில்|எதிரில்)/i);

  if (nearMatch && nearMatch[1]) {
    landmark = nearMatch[1].replace(/^(?:and|,)\s*/i, '').trim();
  }

  // Extract line1 (address before landmark / pincode clause)
  let line1 = null;
  const hasAddressContent = /[a-zA-Z\u0900-\u097F\u0B80-\u0BFF]{3,}/.test(
    cleaned.replace(/\b(sorry|hai|pin\s*code|pincode|pin)\b/gi, '').replace(/\d{5,6}/g, '')
  );

  if (hasAddressContent) {
    let part = cleaned
      .replace(/,?\s*(?:pin\s*code|pincode|pin|पिन\s*कोड|பின்\s*கோடு)\s*[:\-]?\s*\d{5,6}\b.*$/i, '')
      .replace(/,?\s*(?:near|opposite|opp\.?|behind|beside|landmark\s*[:\-]?)\s+.*$/i, '')
      .replace(/,?\s*[^,.;\n]+\s+(?:ke\s+paas|k\s+paas|ke\s+samne|के\s+पास|के\s+सामने|அருகில்|எதிரில்).*$/i, '')
      .replace(/\b\d{5,6}\b/g, '')
      .replace(/[,.\s]+$/, '')
      .trim();

    if (looksLikeAddressLine(part)) {
      line1 = part;
    }
  }

  return { line1, landmark, pincode };
}

function extractFields(text, { now = new Date(), maxDaysAhead = 3 } = {}) {
  const dayOffset = extractDayOffset(text);
  const explicitDate = extractExplicitDate(text);
  const resolvedDate = explicitDate || (dayOffset !== null ? resolveDayOffsetToIso(dayOffset, { now, maxDaysAhead }) : null);
  const slot = extractSlot(text);
  const { line1, landmark, pincode } = extractAddressParts(text);

  return {
    dayOffset,
    deliveryDate: resolvedDate || (dayOffset !== null ? formatIsoDate(new Date(now.getTime() + dayOffset * 86400000)) : null),
    slot,
    line1,
    landmark,
    pincode,
  };
}

module.exports = {
  extractDayOffset,
  extractSlot,
  extractExplicitDate,
  extractPincode,
  extractAddressParts,
  extractFields,
};
