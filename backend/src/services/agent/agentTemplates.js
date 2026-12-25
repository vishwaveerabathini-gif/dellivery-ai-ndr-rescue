/**
 * Localized, brand-polite response templates for English, Hindi (Devanagari),
 * Hinglish (Roman Hindi), and Tamil script.
 */

function slotLabel(slot, lang) {
  const map = {
    morning: { en: 'morning', hi: 'सुबह', hinglish: 'subah', ta: 'காலை' },
    afternoon: { en: 'afternoon', hi: 'दोपहर', hinglish: 'dopahar', ta: 'மதியம்' },
    evening: { en: 'evening', hi: 'शाम', hinglish: 'shaam', ta: 'மாலை' },
  };
  return map[slot]?.[lang] || slot || '';
}

function openingMessage(shipment, lang = 'en') {
  const brand = shipment.brand || 'our partner brand';
  const awb = shipment.awb;
  const reason = shipment.reasonCode;
  const remark = String(shipment.courierRemark || '').toLowerCase();

  if (reason === 'ADDRESS_ISSUE') {
    if (lang === 'hi') return `नमस्ते! ${brand} से आपका ऑर्डर (${awb}) पते की समस्या के कारण डिलीवर नहीं हो सका। कृपया पूरा पता (मकान नंबर), लैंडमार्क और 6-अंकों का पिनकोड साझा करें।`;
    if (lang === 'hinglish') return `Namaste! ${brand} ka aapka order (${awb}) address issue ki wajah se deliver nahi ho saka. Kripya sahi address (house no.), landmark aur 6-digit pincode bata dijiye.`;
    if (lang === 'ta') return `வணக்கம்! ${brand} ஆர்டர் (${awb}) முகவரி சிக்கலால் டெலிவரி செய்ய முடியவில்லை. தயவுசெய்து சரியான முகவரி, அருகிலுள்ள அடையாளம் மற்றும் 6 இலக்க பின்கோடை பகிரவும்.`;
    return `Hello! We could not deliver your ${brand} order (${awb}) due to an address issue. Please share your corrected house/flat number, a nearby landmark, and your 6-digit pincode.`;
  }

  if (reason === 'COD_NOT_READY') {
    if (lang === 'hi') return `नमस्ते! ${brand} से आपका COD ऑर्डर (${awb}, ₹${shipment.codAmount}) कैश उपलब्ध न होने से डिलीवर नहीं हो सका। क्या आप ऑनलाइन (प्रीपेड) भुगतान करना चाहेंगे या कोई दूसरा डिलीवरी समय चुनना चाहेंगे?`;
    if (lang === 'hinglish') return `Namaste! ${brand} ka aapka COD order (${awb}, ₹${shipment.codAmount}) cash ready na hone ki wajah se deliver nahi hua. Kya aap online (prepaid) pay karna chahenge ya koi aur delivery slot chahiye?`;
    if (lang === 'ta') return `வணக்கம்! ${brand} COD ஆர்டர் (${awb}, ₹${shipment.codAmount}) பணம் தயாராக இல்லாததால் டெலிவரி செய்ய முடியவில்லை. ஆன்லைனில் (ப்ரீபெய்ட்) செலுத்த விரும்புகிறீர்களா அல்லது வேறு நேரத்தை தேர்வு செய்கிறீர்களா?`;
    return `Hello! We could not deliver your ${brand} COD order (${awb}, ₹${shipment.codAmount}) because cash was not ready. Would you like to switch to prepaid online payment or pick another delivery slot?`;
  }

  if (reason === 'CUSTOMER_REFUSED') {
    const notOrdered = remark.includes('not ordered');
    if (notOrdered) {
      if (lang === 'hi') return `नमस्ते! ${brand} से आपका ऑर्डर (${awb}) आज डिलीवर नहीं हो सका क्योंकि बताया गया कि यह ऑर्डर नहीं किया गया। क्या आप इस ऑर्डर को पहचानते हैं? अगर नहीं चाहिए तो हम इसे वापस भेज देंगे।`;
      if (lang === 'hinglish') return `Namaste! ${brand} ka order (${awb}) deliver nahi hua kyunki bataya gaya ki yeh order nahi kiya gaya. Kya aap yeh order pehchante hain? Nahi chahiye toh hum politely return kar denge.`;
      if (lang === 'ta') return `வணக்கம்! ${brand} ஆர்டர் (${awb}) ஆர்டர் செய்யவில்லை என தெரிவிக்கப்பட்டதால் டெலிவரி செய்யப்படவில்லை. இந்த ஆர்டரை நீங்கள் செய்தீர்களா? வேண்டாமெனில் திருப்பி அனுப்புவோம்.`;
      return `Hello! Your ${brand} order (${awb}) could not be delivered because it was marked "not ordered." Do you recognize this order? If not, no worries—we can arrange a return.`;
    }
    if (lang === 'hi') return `नमस्ते! ${brand} से आपका ऑर्डर (${awb}) आज डिलीवरी पर मना कर दिया गया। क्या आप इसे दोबारा डिलीवर करवाना चाहते हैं या वापस (RTO) भेजना चाहते हैं?`;
    if (lang === 'hinglish') return `Namaste! ${brand} ka aapka order (${awb}) aaj refuse kiya gaya. Kya aap ise dubara deliver karwana chahte hain ya cancel/return (RTO) kar dein?`;
    if (lang === 'ta') return `வணக்கம்! ${brand} ஆர்டர் (${awb}) இன்று மறுக்கப்பட்டது. இதை மீண்டும் டெலிவரி செய்ய வேண்டுமா அல்லது திருப்பி அனுப்ப வேண்டுமா?`;
    return `Hello! Delivery for your ${brand} order (${awb}) was refused today. Would you like to reschedule delivery or confirm a return (RTO)?`;
  }

  if (reason === 'FUTURE_DELIVERY_REQUESTED') {
    if (lang === 'hi') return `नमस्ते! ${brand} से आपका ऑर्डर (${awb}) आपके अनुरोध पर रोका गया है। कृपया अगले 3 दिनों में (रविवार को छोड़कर) अपनी पसंदीदा तारीख और समय (सुबह/दोपहर/शाम) बताएं।`;
    if (lang === 'hinglish') return `Namaste! ${brand} ka aapka order (${awb}) future delivery ke liye hold hai. Agle 3 din (Sunday chhodkar) mein se kaunsi date aur slot (subah/dopahar/shaam) theek rahega?`;
    if (lang === 'ta') return `வணக்கம்! ${brand} ஆர்டர் (${awb}) பின்னர் டெலிவரி செய்ய வைக்கப்பட்டுள்ளது. அடுத்த 3 நாட்களில் (ஞாயிறு தவிர) வசதியான நாள் மற்றும் நேரத்தை (காலை/மதியம்/மாலை) கூறவும்.`;
    return `Hello! Your ${brand} order (${awb}) is on hold as requested. Please share your preferred date (within 3 days, excluding Sunday) and time slot (morning, afternoon, or evening).`;
  }

  // CUSTOMER_NOT_REACHABLE / OTHER_FAILURES
  if (lang === 'hi') return `नमस्ते! ${brand} से आपका ऑर्डर (${awb}) डिलीवर करने की कोशिश की गई लेकिन आपसे संपर्क नहीं हो सका। कृपया बताएं कि अगले 3 दिनों में (रविवार छोड़कर) किस दिन और समय (सुबह/दोपहर/शाम) डिलीवरी सही रहेगी?`;
  if (lang === 'hinglish') return `Namaste! ${brand} ka aapka order (${awb}) deliver karne ki koshish ki gayi par call connect nahi hua. Agle 3 din (Sunday chhodkar) mein kaunsi date aur slot (subah/dopahar/shaam) convenient rahega?`;
  if (lang === 'ta') return `வணக்கம்! ${brand} ஆர்டர் (${awb}) டெலிவரி செய்ய முயன்றோம், ஆனால் தொடர்பு கொள்ள முடியவில்லை. அடுத்த 3 நாட்களில் (ஞாயிறு தவிர) எந்த நாள் மற்றும் நேரம் (காலை/மதியம்/மாலை) வசதியாக இருக்கும்?`;
  return `Hello! We tried delivering your ${brand} order (${awb}), but could not reach you. Which date (within 3 days, excluding Sunday) and slot (morning, afternoon, or evening) works best for you?`;
}

function askConfirmation(action, data, lang = 'en') {
  if (action === 'reattempt') {
    const sl = slotLabel(data.slot, lang);
    if (lang === 'hi') return `पुष्टि करें: क्या हम आपकी डिलीवरी ${data.date} (${sl}) के लिए शेड्यूल कर दें? कृपया "हाँ, सही है" लिखें।`;
    if (lang === 'hinglish') return `Please confirm: kya hum aapki delivery ${data.date} (${sl}) ke liye schedule kar dein? "Haan sahi hai" reply karein.`;
    if (lang === 'ta') return `தயவுசெய்து உறுதிப்படுத்தவும்: ${data.date} (${sl}) அன்று மீண்டும் டெலிவரி அமைக்கலாமா? "ஆம், சரி" என பதிலளிக்கவும்.`;
    return `Please confirm: should I schedule your delivery re-attempt for ${data.date} (${data.slot})? Reply "Yes, correct" to confirm.`;
  }
  if (action === 'address_update') {
    const lm = data.landmark ? `, landmark: ${data.landmark}` : '';
    if (lang === 'hi') return `पुष्टि करें: नया पता "${data.line1}"${lm}, पिनकोड ${data.pincode} अपडेट करें? कृपया "हाँ, सही है" लिखें।`;
    if (lang === 'hinglish') return `Please confirm: naya address "${data.line1}"${lm}, pincode ${data.pincode} update kar dein? "Haan sahi hai" reply karein.`;
    if (lang === 'ta') return `தயவுசெய்து உறுதிப்படுத்தவும்: புதிய முகவரி "${data.line1}"${lm}, பின்கோடு ${data.pincode} மாற்றலாமா? "ஆம், சரி" என பதிலளிக்கவும்.`;
    return `Please confirm: should I update your delivery address to "${data.line1}"${lm}, pincode ${data.pincode}? Reply "Yes, correct" to confirm.`;
  }
  if (action === 'prepaid') {
    if (lang === 'hi') return `पुष्टि करें: क्या हम आपके ऑर्डर को प्रीपेड (ऑनलाइन भुगतान) में बदल दें? भुगतान लिंक SMS/TMS से भेजा जाएगा। "हाँ, सही है" लिखें।`;
    if (lang === 'hinglish') return `Please confirm: kya hum aapke order ko prepaid (online payment) mein switch kar dein? Payment link TMS bhej dega. "Haan sahi hai" reply karein.`;
    if (lang === 'ta') return `தயவுசெய்து உறுதிப்படுத்தவும்: உங்கள் ஆர்டரை ப்ரீபெய்ட் (ஆன்லைன் கட்டணம்) ஆக மாற்றலாமா? கட்டண இணைப்பு அனுப்பப்படும். "ஆம், சரி" என பதிலளிக்கவும்.`;
    return `Please confirm: should I switch your order to prepaid online payment? The payment link will be sent via the TMS. Reply "Yes, correct" to confirm.`;
  }
  // rto
  if (lang === 'hi') return `पुष्टि करें: क्या आप इस ऑर्डर को रद्द कर वापस भेजना (RTO) चाहते हैं? "हाँ, सही है" लिखें।`;
  if (lang === 'hinglish') return `Please confirm: kya aap yeh order cancel karke return (RTO) karwana chahte hain? "Haan sahi hai" reply karein.`;
  if (lang === 'ta') return `தயவுசெய்து உறுதிப்படுத்தவும்: இந்த ஆர்டரை ரத்து செய்து திருப்பி அனுப்ப (RTO) வேண்டுமா? "ஆம், சரி" என பதிலளிக்கவும்.`;
  return `Please confirm: would you like me to cancel and return (RTO) this order? Reply "Yes, correct" to confirm.`;
}

function actionConfirmedReply(action, data, lang = 'en') {
  if (action === 'reattempt') {
    const sl = slotLabel(data.slot, lang);
    if (lang === 'hi') return `धन्यवाद! आपकी डिलीवरी ${data.date} (${sl}) के लिए सफलतापूर्वक शेड्यूल कर दी गई है।`;
    if (lang === 'hinglish') return `Thank you! Aapki delivery ${data.date} (${sl}) ke liye successfully schedule kar di gayi hai.`;
    if (lang === 'ta') return `நன்றி! உங்கள் டெலிவரி ${data.date} (${sl}) அன்று வெற்றிகரமாக பதிவு செய்யப்பட்டது.`;
    return `Thank you! Your delivery re-attempt is confirmed and updated for ${data.date} (${data.slot}).`;
  }
  if (action === 'address_update') {
    if (lang === 'hi') return `धन्यवाद! आपका नया पता (पिनकोड ${data.pincode}) TMS में सफलतापूर्वक अपडेट हो गया है।`;
    if (lang === 'hinglish') return `Thank you! Aapka naya address (pincode ${data.pincode}) TMS mein successfully update ho gaya hai.`;
    if (lang === 'ta') return `நன்றி! உங்கள் புதிய முகவரி (பின்கோடு ${data.pincode}) வெற்றிகரமாக புதுப்பிக்கப்பட்டது.`;
    return `Thank you! Your updated address (pincode ${data.pincode}) has been saved in our delivery system.`;
  }
  if (action === 'prepaid') {
    if (lang === 'hi') return `धन्यवाद! आपका ऑर्डर प्रीपेड में बदल दिया गया है। भुगतान लिंक जल्द ही आपको भेज दिया जाएगा।`;
    if (lang === 'hinglish') return `Thank you! Aapka order prepaid mein switch ho gaya hai. Payment link aapko jald hi mil jayega.`;
    if (lang === 'ta') return `நன்றி! உங்கள் ஆர்டர் ப்ரீபெய்ட் ஆக மாற்றப்பட்டது. கட்டண இணைப்பு விரைவில் அனுப்பப்படும்.`;
    return `Thank you! Your order has been switched to prepaid. You will receive the online payment link shortly.`;
  }
  // rto
  if (lang === 'hi') return `आपकी पुष्टि के लिए धन्यवाद। इस ऑर्डर की वापसी (RTO) दर्ज कर ली गई है।`;
  if (lang === 'hinglish') return `Confirmation ke liye thank you. Is order ka return (RTO) confirm kar diya gaya hai.`;
  if (lang === 'ta') return `உறுதிப்படுத்தலுக்கு நன்றி. இந்த ஆர்டர் திருப்பி அனுப்ப (RTO) பதிவு செய்யப்பட்டது.`;
  return `Thank you for confirming. This order has been marked for return (RTO).`;
}

function optOutReply(lang = 'en') {
  if (lang === 'hi') return 'आपकी ऑप्ट-आउट अनुरोध दर्ज कर ली गई है। अब आपको कोई स्वचालित संदेश नहीं भेजा जाएगा।';
  if (lang === 'hinglish') return 'Aapko opt-out kar diya gaya hai. Ab se aapko koi automated message nahi bheja jayega.';
  if (lang === 'ta') return 'உங்கள் விருப்பப்படி தானியங்கி செய்திகள் நிறுத்தப்பட்டுள்ளன. இனி செய்தி அனுப்பப்பட மாட்டாது.';
  return 'You have been opted out. You will not receive any further automated messages from us.';
}

function politeAbuseCloseReply(lang = 'en') {
  if (lang === 'hi') return 'असुविधा के लिए हमें खेद है। मैं यह चैट यहीं बंद कर रहा हूँ। अधिक सहायता के लिए हमारी सहायता टीम आपसे संपर्क कर सकती है। धन्यवाद।';
  if (lang === 'hinglish') return 'Inconvenience ke liye sorry. Main yeh chat yahin close kar raha hoon. Zaroorat hone par hamari support team help karegi. Thank you.';
  if (lang === 'ta') return 'சிரமத்திற்கு வருந்துகிறோம். இந்த உரையாடலை இத்துடன் முடிக்கிறேன். தேவைப்பட்டால் எங்கள் ஆதரவு குழு உதவும். நன்றி.';
  return 'I apologize for the inconvenience. I am closing this conversation politely now. Our operations support team is available if you need further help.';
}

function redirectReply(lang = 'en') {
  if (lang === 'hi') return 'मैं केवल आपकी लंबित डिलीवरी में मदद कर सकता हूँ। क्या आप नया डिलीवरी समय, सही पता या वापसी (RTO) चुनना चाहेंगे?';
  if (lang === 'hinglish') return 'Main sirf aapki pending delivery ke baare mein help kar sakta hoon. Kya aap delivery slot, sahi address ya return (RTO) batana chahenge?';
  if (lang === 'ta') return 'உங்கள் டெலிவரி குறித்து மட்டுமே என்னால் உதவ முடியும். புதிய டெலிவரி நேரம், சரியான முகவரி அல்லது ரத்து செய்வது பற்றி தெரிவிக்கவும்.';
  return 'I can only help with your pending delivery. Would you like to reschedule a delivery slot, update your address, switch to prepaid, or return the order?';
}

function reminderReply(shipment, lang = 'en') {
  if (lang === 'hi') return `रिमाइंडर: ${shipment.brand} का आपका ऑर्डर (${shipment.awb}) डिलीवरी के लिए तैयार है। कृपया अपनी पसंदीदा तारीख/समय, सही पता या वापसी की जानकारी साझा करें।`;
  if (lang === 'hinglish') return `Reminder: ${shipment.brand} ka aapka order (${shipment.awb}) delivery ke liye pending hai. Kripya preferred slot, sahi address ya return preference batayein.`;
  if (lang === 'ta') return `நினைவூட்டல்: உங்கள் ${shipment.brand} ஆர்டர் (${shipment.awb}) டெலிவரிக்காக காத்திருக்கிறது. விருப்பமான நேரம், முகவரி அல்லது ரத்து முடிவை தெரிவிக்கவும்.`;
  return `Friendly reminder: your ${shipment.brand} order (${shipment.awb}) is awaiting your delivery preference. Please share a preferred slot, updated address, or let us know if you'd like to return it.`;
}

function invalidPincodeReply(badPin, reason, lang = 'en') {
  const unserved = reason === 'UNSERVED';
  if (lang === 'hi') {
    return unserved
      ? `पिनकोड ${badPin} अभी हमारे सेवा क्षेत्र में नहीं है। कृपया कोई अन्य सेवा योग्य 6-अंकों का पिनकोड साझा करें।`
      : `पिनकोड ${badPin} अमान्य है (6 अंकों का होना चाहिए)। कृपया सही 6-अंकों का पिनकोड बताएं।`;
  }
  if (lang === 'hinglish') {
    return unserved
      ? `Pincode ${badPin} par abhi delivery service available nahi hai. Kripya koi aur valid 6-digit pincode batayein.`
      : `Pincode ${badPin} valid nahi hai (6 digits hona chahiye). Kripya sahi 6-digit pincode batayein.`;
  }
  if (lang === 'ta') {
    return unserved
      ? `பின்கோடு ${badPin} தற்போது சேவையில் இல்லை. தயவுசெய்து வேறு சரியான 6 இலக்க பின்கோடை பகிரவும்.`
      : `பின்கோடு ${badPin} தவறானது (6 இலக்கங்கள் இருக்க வேண்டும்). சரியான 6 இலக்க பின்கோடை அனுப்பவும்.`;
  }
  return unserved
    ? `Sorry, pincode ${badPin} is currently not serviceable. Please share another serviceable 6-digit pincode or we can connect you with our support team.`
    : `Sorry, "${badPin}" is not a valid 6-digit pincode. Please share the correct 6-digit pincode.`;
}

function sundayOrDateErrorReply(reason, allowedDates, lang = 'en') {
  const opts = allowedDates.map((d) => d.date).join(', ');
  if (reason === 'SUNDAY_NOT_ALLOWED') {
    if (lang === 'hi') return `रविवार को डिलीवरी उपलब्ध नहीं है। कृपया इन तारीखों में से चुनें: ${opts}`;
    if (lang === 'hinglish') return `Sunday ko delivery available nahi hoti. Kripya inmein se koi date chunein: ${opts}`;
    if (lang === 'ta') return `ஞாயிற்றுக்கிழமை டெலிவரி இல்லை. இந்த தேதிகளில் ஒன்றை தேர்வு செய்யவும்: ${opts}`;
    return `Sorry, deliveries are not available on Sundays. Please pick one of these dates: ${opts}`;
  }
  if (lang === 'hi') return `कृपया अगले 3 दिनों की तारीख चुनें: ${opts}`;
  if (lang === 'hinglish') return `Kripya agle 3 din ki date chunein: ${opts}`;
  if (lang === 'ta') return `அடுத்த 3 நாட்களில் ஒரு தேதியை தேர்வு செய்யவும்: ${opts}`;
  return `Please choose a delivery date within the next 3 days: ${opts}`;
}

function askMissingFieldsReply(action, missing, lang = 'en') {
  if (action === 'reattempt') {
    if (missing.includes('date') && missing.includes('slot')) {
      if (lang === 'hi') return 'कृपया अपनी पसंदीदा डिलीवरी तारीख (आज से 3 दिन के भीतर, रविवार छोड़कर) और समय (सुबह/दोपहर/शाम) बताएं।';
      if (lang === 'hinglish') return 'Kripya apni preferred date (agle 3 din, Sunday chhodkar) aur slot (subah/dopahar/shaam) batayein.';
      if (lang === 'ta') return 'தயவுசெய்து விருப்பமான தேதி (3 நாட்களுக்குள், ஞாயிறு தவிர) மற்றும் நேரம் (காலை/மதியம்/மாலை) கூறவும்.';
      return 'Please share your preferred delivery date (today to 3 days ahead, excluding Sunday) and time slot (morning, afternoon, or evening).';
    }
    if (missing.includes('slot')) {
      if (lang === 'hi') return 'कृपया अपना पसंदीदा समय चुनें: सुबह, दोपहर या शाम।';
      if (lang === 'hinglish') return 'Kaunsa slot convenient rahega: subah, dopahar ya shaam?';
      if (lang === 'ta') return 'எந்த நேரம் வசதியாக இருக்கும்: காலை, மதியம் அல்லது மாலை?';
      return 'Which time slot works best for you: morning, afternoon, or evening?';
    }
    if (lang === 'hi') return 'कृपया अपनी पसंदीदा तारीख बताएं (आज, कल या परसों, रविवार छोड़कर)।';
    if (lang === 'hinglish') return 'Kaunsi date sahi rahegi (aaj, kal ya parso, Sunday chhodkar)?';
    if (lang === 'ta') return 'எந்த தேதி வசதியாக இருக்கும் (இன்று, நாளை அல்லது நாளை மறுநாள், ஞாயிறு தவிர)?';
    return 'Which date works best for you (today, tomorrow, or day after tomorrow, excluding Sunday)?';
  }
  // address_update
  const labels = {
    line1: { en: 'house/flat number & street', hi: 'मकान नंबर और गली', hinglish: 'house/flat no. aur street', ta: 'வீட்டு எண் மற்றும் தெரு' },
    landmark: { en: 'a nearby landmark', hi: 'नजदीकी लैंडमार्क', hinglish: 'landmark', ta: 'அருகிலுள்ள அடையாளம்' },
    pincode: { en: '6-digit pincode', hi: '6-अंकों का पिनकोड', hinglish: '6-digit pincode', ta: '6 இலக்க பின்கோடு' },
  };
  const needed = missing.map((m) => labels[m]?.[lang] || m).join(', ');
  if (lang === 'hi') return `कृपया ${needed} साझा करें।`;
  if (lang === 'hinglish') return `Kripya ${needed} bata dijiye.`;
  if (lang === 'ta') return `தயவுசெய்து ${needed} பகிரவும்.`;
  return `Could you please share your ${needed}?`;
}

module.exports = {
  openingMessage,
  askConfirmation,
  actionConfirmedReply,
  optOutReply,
  politeAbuseCloseReply,
  redirectReply,
  reminderReply,
  invalidPincodeReply,
  sundayOrDateErrorReply,
  askMissingFieldsReply,
};
