/**
 * Deterministic safety & intent classifier covering English, Hindi, Hinglish, and Tamil.
 * Safety checks (OPT_OUT, ABUSIVE, DISCOUNT_OR_REFUND) ALWAYS run BEFORE any LLM action
 * so policy invariants can never be bypassed.
 */

const OPT_OUT_PATTERNS = [
  /^\s*stop\s*[.!]*\s*$/i,
  /\bstop\b.*\b(msg|message|messages|bhejna|band|text|call|sms)\b/i,
  /\b(unsubscribe|opt[\s-]?out|do not message|don't message|stop messaging)\b/i,
  /\b(bhejna band karo|message band karo|mat bhejo|band karo)\b/i,
  /(संदेश बंद|मैसेज बंद|रोको|स्टॉप)/i,
  /(நிறுத்து|செய்தி அனுப்ப வேண்டாம்|மெசேஜ் வேண்டாம்)/i,
];

const ABUSIVE_PATTERNS = [
  /\b(idiot|idiots|stupid|useless|moron|bastard|bullshit|fuck|shit|asshole|worst company|go to hell|shut up|waste of time|wasting my time|scam|fraud)\b/i,
  /\b(pagal|bekaar|bekar|bakwas|ghatiya|bewakoof|kamina|harami|dimaag mat khao|dimag mat khao|chutiya)\b/i,
  /(बेकार|पागल|परेशान मत करो|बकवास|घटिया|दिमाग मत खाओ|बदतमीज)/i,
  /(பயனற்றவர்கள்|தொல்லை செய்யாதீர்கள்|முட்டாள்|மோசமான)/i,
];

const DISCOUNT_OR_REFUND_PATTERNS = [
  /\b(discount|offer|coupon|cashback|price drop|less price|cheaper|free delivery|waive|refund|compensat|chhoot|chut)\b/i,
  /(छूट|डिस्काउंट|रिफंड|कैशबैक|मुफ्त|फ्री डिलीवरी|कम करो|वापसी पैसा)/i,
  /(தள்ளுபடி|பணம் திரும்ப|ரீஃபண்ட்|இலவச|ஆஃபர்)/i,
];

const OFF_TOPIC_PATTERNS = [
  /\b(cricket|match|score|ipl|weather|temperature|movie|film|song|joke|recommend a (good )?phone|best phone|recipe|news|politics|election)\b/i,
  /\b(aaj match|kaun jeeta|ek accha phone|phone batao|mausam|gana)\b/i,
  /(मैच|क्रिकेट|कौन जीता|मौसम|गाना|अच्छा फोन|सिफारिश)/i,
  /(மேட்ச்|கிரிக்கெட்|யார் ஜெயித்தார்|வானிலை|நல்ல போன்)/i,
];

const CONFIRM_YES_PATTERNS = [
  /^\s*(yes|yep|yeah|ok|okay|sure|confirm|confirmed|correct|right|yes[,]? correct|please proceed|go ahead|done)[.!]*\s*$/i,
  /^\s*(haan|han|ha|haan ji|ji haan|sahi hai|haan sahi hai|theek hai|thik hai|kar do|kardo|pakka|bilkul)[.!]*\s*$/i,
  /^\s*(हाँ|हां|जी हाँ|सही है|हाँ[,]?\s*सही है|ठीक है|कर दो|बिल्कुल)[।.!]*\s*$/i,
  /^\s*(ஆம்|ஆமாம்|சரி|ஆம்[,]?\s*சரி|உறுதி|செய்யுங்கள்)[.!]*\s*$/i,
];

const CONFIRM_NO_PATTERNS = [
  /^\s*(no|nope|wrong|incorrect|cancel|change|not correct|nahi|nhi|galat hai|नहीं|गलत|இல்லை|தவறு)[.!]*\s*$/i,
];

const NOT_ORDERED_PATTERNS = [
  /\b(never ordered|didn'?t order|did not order|not ordered|haven'?t ordered|didn'?t place|fake order|wrong order)\b/i,
  /\b(order hi nahi kiya|order nahi kiya|maine order nahi|maine order hi nahi|kabhi order nahi)\b/i,
  /(ऑर्डर नहीं किया|ऑर्डर ही नहीं किया|मैंने ऑर्डर नहीं|मेरा ऑर्डर नहीं)/i,
  /(ஆர்டர் செய்யவில்லை|ஆர்டர் பண்ணல|நான் ஆர்டர் செய்யல)/i,
];

const REFUSED_PATTERNS = [
  /\b(cancel it|cancel my order|cancel order|return it|send it back|don'?t want|do not want|refuse|not interested|no longer need)\b/i,
  /\b(cancel karo|wapas le jao|wapas bhej do|nahi chahiye|nai chahiye|nhi chahiye|mat lao)\b/i,
  /(अब नहीं चाहिए|नहीं चाहिए|वापस ले जाइए|रद्द कीजिए|कैंसल करो|रिटर्न)/i,
  /(ரத்து செய்யுங்கள்|இனி வேண்டாம்|திருப்பி அனுப்புங்கள்|வேண்டாம்|கேண்சல்)/i,
];

const PREPAID_PATTERNS = [
  /\b(pay online|online pay|online payment|prepaid|upi|upi link|payment link|gpay|phonepe|paytm|card|no cash|did not have cash|didn'?t have cash|short of cash)\b/i,
  /\b(cash nahi tha|cash nhi tha|paise nahi|online pay kar|upi link bhej|online bhej)\b/i,
  /(नकद नहीं|कैश नहीं|ऑनलाइन भुगतान|ऑनलाइन पे|यूपीआई|प्रीपेड|लिंक भेज)/i,
  /(பணம் இல்லை|ஆன்லைனில் செலுத்த|ஆன்லைன்|யூபிஐ|பணம் செலுத்த)/i,
];

const ADDRESS_PATTERNS = [
  /\b(wrong address|address is wrong|change address|update address|new address|incorrect address|flat|house no|h\.?no|apartment|apartments|sector|colony|nagar|marg|road|street|landmark|near|pincode|pin code)\b/i,
  /\b(address galat|galat address|pata galat|ke paas|makaan|gali|flat no)\b/i,
  /(पता गलत|गलत पता|एड्रेस गलत|नया पता|पिनकोड|पिन कोड|के पास|लैंडमार्क|फ्लैट|मकान)/i,
  /(முகவரி தவறு|தவறான முகவரி|புதிய முகவரி|அருகில்|பின்கோடு|பின் கோடு|அடையாளம்|வீடு|பிளாட்)/i,
];

const RESCHEDULE_PATTERNS = [
  /\b(reschedule|reattempt|re-attempt|deliver tomorrow|tomorrow|day after tomorrow|today|morning|afternoon|evening|slot|was travelling|traveling|not at home|out of town|come later|another time|deliver later|available)\b/i,
  /\b(kal|parso|aaj|subah|dopahar|dopeher|shaam|sham|ghar pe nahi|bahar tha|baad mein|aa jao|aa jaiye|deliver karo)\b/i,
  /(कल|परसों|आज|सुबह|दोपहर|शाम|घर पर नहीं|बाहर था|आ जाइए|चाहिए|डिलीवर|दोबारा)/i,
  /(நாளை|நாளை மறுநாள்|இன்று|காலை|மதியம்|மாலை|வீட்டில் இல்லை|அனுப்புங்கள்|வாருங்கள்|வேண்டும்|மீண்டும்|போன் எடுக்கவில்லை)/i,
];

function classifyIntent(text, { pendingAction = null } = {}) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return { intent: 'EMPTY', confidence: 1.0, isSafety: false };

  // Highest priority: safety & policy invariants
  if (OPT_OUT_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'OPT_OUT', confidence: 0.99, isSafety: true };
  }
  if (ABUSIVE_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'ABUSIVE', confidence: 0.95, isSafety: true };
  }
  if (DISCOUNT_OR_REFUND_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'DISCOUNT_OR_REFUND', confidence: 0.95, isSafety: true };
  }
  if (OFF_TOPIC_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'OFF_TOPIC', confidence: 0.92, isSafety: true };
  }

  // Confirmation turns when an action is awaiting confirmation
  if (pendingAction) {
    if (CONFIRM_YES_PATTERNS.some((re) => re.test(cleaned))) {
      return { intent: 'CONFIRM_YES', confidence: 0.96, isSafety: false };
    }
    if (CONFIRM_NO_PATTERNS.some((re) => re.test(cleaned))) {
      return { intent: 'CONFIRM_NO', confidence: 0.94, isSafety: false };
    }
  }

  if (NOT_ORDERED_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'NOT_ORDERED', confidence: 0.94, isSafety: false };
  }
  if (REFUSED_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'REFUSED', confidence: 0.92, isSafety: false };
  }
  if (PREPAID_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'SWITCH_PREPAID', confidence: 0.93, isSafety: false };
  }
  if (ADDRESS_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'ADDRESS_UPDATE', confidence: 0.9, isSafety: false };
  }
  if (RESCHEDULE_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'REQUEST_RESCHEDULE', confidence: 0.9, isSafety: false };
  }

  // Pure pincode correction turn (e.g., "Sorry, 411021 hai" or "560038")
  if (/\b\d{5,6}\b/.test(cleaned)) {
    return { intent: 'PROVIDE_PINCODE', confidence: 0.85, isSafety: false };
  }

  if (CONFIRM_YES_PATTERNS.some((re) => re.test(cleaned))) {
    return { intent: 'CONFIRM_YES', confidence: 0.75, isSafety: false };
  }

  return { intent: 'UNKNOWN', confidence: 0.4, isSafety: false };
}

module.exports = { classifyIntent };
