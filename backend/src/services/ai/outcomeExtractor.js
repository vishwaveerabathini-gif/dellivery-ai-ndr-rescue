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

function extractAddressParts(text) {
  const raw = String(text || '').trim();
  const pincode = extractPincode(raw);

  // Strip common multilingual lead-in phrases
  let cleaned = raw
    .replace(/^(the\s+)?address\s+is\s+wrong[.,!\s]*(it\s+is\s+)?/i, '')
    .replace(/^wrong\s+address[.,!\s]*/i, '')
    .replace(/^address\s+galat\s+hai[.,!\s]*/i, '')
    .replace(/^pata\s+galat\s+hai[.,!\s]*/i, '')
    .replace(/^(गलत\s+पता|पता\s+गलत\s+है|सही\s+पता\s+है)[.,!।:\s]*/i, '')
    .replace(/^(முகவரி\s+தவறு|தவறான\s+முகவரி)[.,!:\s]*/i, '')
    .trim();

  // Extract landmark across all 4 languages
  let landmark = null;
  const nearMatch =
    cleaned.match(/(?:near|opposite|opp\.?|behind|beside)\s+([^,.;\n]+?)(?=,|\s+(?:pin\s*code|pincode)\b|\s+\d{5,6}\b|$)/i) ||
    cleaned.match(/([^,.;\n]+?)\s+(?:ke\s+paas|k\s+paas|ke\s+samne|के\s+पास|के\s+सामने|அருகில்|எதிரில்)/i);

  if (nearMatch && nearMatch[1]) {
    landmark = nearMatch[1].replace(/^(?:and|,)\s*/i, '').trim();
  }

  // Extract line1 (address before landmark / pincode clause)
  let line1 = null;
  const hasAddressContent = /[a-zA-Z\u0900-\u097F\u0B80-\u0BFF]{3,}/.test(
    cleaned.replace(/\b(sorry|hai|pin\s*code|pincode)\b/gi, '').replace(/\d{5,6}/g, '')
  );

  if (hasAddressContent) {
    let part = cleaned
      .replace(/,?\s*(?:pin\s*code|pincode|पिन\s*कोड|பின்\s*கோடு)\s*[:\-]?\s*\d{5,6}\b.*$/i, '')
      .replace(/,?\s*(?:near|opposite|opp\.?|behind|beside)\s+.*$/i, '')
      .replace(/,?\s*[^,.;\n]+\s+(?:ke\s+paas|k\s+paas|ke\s+samne|के\s+पास|के\s+सामने|அருகில்|எதிரில்).*$/i, '')
      .replace(/\b\d{5,6}\b/g, '')
      .replace(/[,.\s]+$/, '')
      .trim();

    if (part.length >= 6 && !/^(sorry|ok|yes|no|haan|nahi)$/i.test(part)) {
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
