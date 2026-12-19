import { when } from './format.ts';
// Browser client for the SkillSetu API. Session cookies are HTTP-only and sent
// with credentials; state-changing requests carry the CSRF marker header the
// API requires.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(reason);
  }
}
export type Api = <T = unknown>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;

export function createApi(origin: string): Api {
  const base = origin.replace(/\/$/, '') + '/api/v1/auth';
  return async function api<T>(path: string, options: { method?: string; body?: unknown } = {}) {
    const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
    let response: Response;
    try {
      response = await fetch(base + path, {
        method,
        credentials: 'include',
        headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      throw new ApiError(0, 'network');
    }
    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!response.ok) throw new ApiError(response.status, (payload as { error?: string } | null)?.error ?? 'request_failed');
    return payload as T;
  };
}

// [English, Hindi, Marathi]. Numbers that staff can change are not repeated here: the screen
// that offers the action shows them.
const messages = new Map<string, [string, string, string]>([
  ['network', ['Cannot reach the SkillSetu service. Check your connection and try again.', 'SkillSetu सेवा से संपर्क नहीं हो पा रहा। अपना कनेक्शन जाँचें और फिर कोशिश करें।', 'SkillSetu सेवेशी संपर्क होत नाही. तुमचे कनेक्शन तपासा आणि पुन्हा प्रयत्न करा.']],
  ['invalid_credentials', ['Email, password or code is not right. Check the details and try again.', 'ईमेल, पासवर्ड या कोड सही नहीं है। जानकारी जाँचें और फिर कोशिश करें।', 'ईमेल, पासवर्ड किंवा कोड बरोबर नाही. माहिती तपासा आणि पुन्हा प्रयत्न करा.']],
  ['try_later', ['Too many attempts. Please wait a few minutes and try again.', 'बहुत ज़्यादा कोशिशें। कुछ मिनट रुककर फिर कोशिश करें।', 'खूप प्रयत्न झाले. काही मिनिटे थांबून पुन्हा प्रयत्न करा.']],
  ['invalid_request', ['Some details are missing or not in the right format.', 'कुछ जानकारी छूटी है या सही रूप में नहीं है।', 'काही माहिती राहिली आहे किंवा योग्य स्वरूपात नाही.']],
  ['role_denied', ['This account cannot do that.', 'यह खाता ऐसा नहीं कर सकता।', 'हे खाते असे करू शकत नाही.']],
  ['origin_denied', ['Open SkillSetu from http://127.0.0.1 (not localhost) so the secure session works.', 'सुरक्षित सेशन के लिए SkillSetu को http://127.0.0.1 से खोलें (localhost से नहीं)।', 'सुरक्षित सेशनसाठी SkillSetu http://127.0.0.1 वरून उघडा (localhost वरून नाही).']],
  ['slot_taken', ['This professional already has a job at that time. Pick another time or professional.', 'इस समय इन पेशेवर के पास पहले से काम है। दूसरा समय या पेशेवर चुनें।', 'या वेळी या व्यावसायिकाकडे आधीच काम आहे. दुसरी वेळ किंवा व्यावसायिक निवडा.']],
  ['slot_out_of_range', ['Choose one of the times offered in the list.', 'सूची में दिए समयों में से एक चुनें।', 'यादीतील वेळांपैकी एक निवडा.']],
  ['cancel_charge_applies', ['The professional is on the way, so the visit charge applies. Confirm to cancel and pay it.', 'पेशेवर रास्ते में हैं, इसलिए विज़िट शुल्क लगेगा। रद्द करने और भुगतान के लिए पुष्टि करें।', 'व्यावसायिक वाटेत आहेत, त्यामुळे भेट शुल्क लागेल. रद्द करून पैसे देण्यासाठी पुष्टी करा.']],
  ['too_early', ['It is too early for that. The booking shows when it becomes possible.', 'यह अभी बहुत जल्दी है। बुकिंग पर दिखता है कि यह कब संभव होगा।', 'हे अजून खूप लवकर आहे. हे कधी शक्य होईल ते बुकिंगवर दिसते.']],
  ['reason_required', ['For a rating of 2 or less, pick a reason or write a few words.', '2 या कम रेटिंग के लिए कारण चुनें या कुछ शब्द लिखें।', '2 किंवा कमी रेटिंगसाठी कारण निवडा किंवा काही शब्द लिहा.']],
  ['review_locked', ['The time to edit this review has ended.', 'इस समीक्षा को बदलने का समय खत्म हो गया है।', 'हा अभिप्राय बदलण्याची वेळ संपली आहे.']],
  ['rework_not_allowed', ['Rework can be requested once, within the allowed days after the job closes.', 'दोबारा काम एक बार, काम बंद होने के बाद तय दिनों के भीतर माँगा जा सकता है।', 'पुन्हा काम एकदा, काम बंद झाल्यानंतर ठरलेल्या दिवसांत मागता येते.']],
  ['already_reported', ['This has already been reported.', 'यह पहले ही बताया जा चुका है।', 'हे आधीच कळवले आहे.']],
  ['ticket_closed', ['This help request is closed. Open a new one if you still need help.', 'यह सहायता अनुरोध बंद है। अब भी मदद चाहिए तो नया अनुरोध खोलें।', 'ही मदत विनंती बंद आहे. अजून मदत हवी असल्यास नवी विनंती उघडा.']],
  ['hold_expired', ['The time we held for you has ended. Choose the time again.', 'आपके लिए रोका गया समय खत्म हो गया। समय फिर से चुनें।', 'तुमच्यासाठी राखलेली वेळ संपली. वेळ पुन्हा निवडा.']],
  ['no_professional_available', ['No verified professional is free at that time. Choose another time or area.', 'उस समय कोई सत्यापित पेशेवर खाली नहीं है। दूसरा समय या इलाका चुनें।', 'त्या वेळी कोणताही सत्यापित व्यावसायिक मोकळा नाही. दुसरी वेळ किंवा परिसर निवडा.']],
  ['professional_offline', ['This professional is not online for an immediate visit. Choose a time instead.', 'ये पेशेवर तुरंत विज़िट के लिए ऑनलाइन नहीं हैं। इसके बजाय समय चुनें।', 'हे व्यावसायिक तात्काळ भेटीसाठी ऑनलाइन नाहीत. त्याऐवजी वेळ निवडा.']],
  ['professional_required', ['Choose a professional, or use “Book best match”.', 'पेशेवर चुनें, या “सबसे उपयुक्त बुक करें” का उपयोग करें।', 'व्यावसायिक निवडा, किंवा “सर्वोत्तम जुळणी बुक करा” वापरा.']],
  ['offer_expired', ['This job offer has expired and was passed to another professional.', 'यह काम का प्रस्ताव खत्म हो गया और दूसरे पेशेवर को दिया गया।', 'हा कामाचा प्रस्ताव संपला आणि दुसऱ्या व्यावसायिकाला दिला गेला.']],
  ['visit_fee_outside_band', ['The visit charge must be inside the band shown for your trade.', 'विज़िट शुल्क आपकी सेवा के दिखाए गए दायरे में होना चाहिए।', 'भेट शुल्क तुमच्या सेवेसाठी दाखवलेल्या पट्ट्यात असले पाहिजे.']],
  ['profile_required', ['Finish your professional profile first.', 'पहले अपनी पेशेवर प्रोफ़ाइल पूरी करें।', 'आधी तुमचे व्यावसायिक प्रोफाइल पूर्ण करा.']],
  ['slot_required', ['Choose a date and time for the visit.', 'विज़िट की तारीख और समय चुनें।', 'भेटीची तारीख आणि वेळ निवडा.']],
  ['professional_not_eligible', ['This professional is not verified for that trade.', 'ये पेशेवर उस सेवा के लिए सत्यापित नहीं हैं।', 'हे व्यावसायिक त्या सेवेसाठी सत्यापित नाहीत.']],
  ['professional_unavailable', ['This professional is not taking jobs right now.', 'ये पेशेवर अभी काम नहीं ले रहे।', 'हे व्यावसायिक सध्या कामे घेत नाहीत.']],
  ['booking_state', ['This booking has already moved on. Refreshing the latest status.', 'यह बुकिंग आगे बढ़ चुकी है। नई स्थिति ला रहे हैं।', 'हे बुकिंग पुढे गेले आहे. नवीन स्थिती आणत आहोत.']],
  ['items_pending', ['Approve or decline the extra work before paying.', 'भुगतान से पहले अतिरिक्त काम मंज़ूर या अस्वीकार करें।', 'पैसे देण्यापूर्वी जादा काम मंजूर किंवा नामंजूर करा.']],
  ['wrong_code', ['That start code does not match. Ask the customer to read it again.', 'यह स्टार्ट कोड मेल नहीं खाता। ग्राहक से फिर पढ़ने को कहें।', 'हा स्टार्ट कोड जुळत नाही. ग्राहकाला पुन्हा वाचायला सांगा.']],
  ['too_many_attempts', ['Too many wrong codes. Ask the customer to contact support.', 'बहुत ज़्यादा गलत कोड। ग्राहक से सहायता टीम से संपर्क करने को कहें।', 'खूप चुकीचे कोड. ग्राहकाला सहाय्य टीमशी संपर्क करायला सांगा.']],
  ['review_not_allowed', ['A review can be left once, after a paid job.', 'समीक्षा एक बार, भुगतान वाले काम के बाद दी जा सकती है।', 'अभिप्राय एकदा, पैसे दिलेल्या कामानंतर देता येतो.']],
  ['address_limit', ['You can save up to 10 addresses. Remove one to add another.', 'आप 10 पते तक सहेज सकते हैं। नया जोड़ने के लिए एक हटाएँ।', 'तुम्ही 10 पत्त्यांपर्यंत जतन करू शकता. नवा जोडण्यासाठी एक काढा.']],
  ['too_fast', ['You are sending too quickly. Wait a moment and try again.', 'आप बहुत जल्दी भेज रहे हैं। थोड़ा रुककर फिर कोशिश करें।', 'तुम्ही खूप पटकन पाठवत आहात. थोडे थांबून पुन्हा प्रयत्न करा.']],
  ['chat_closed', ['This chat is closed for new messages. You can still read it.', 'इस चैट में अब नए संदेश नहीं भेजे जा सकते। आप इसे पढ़ सकते हैं।', 'या चॅटमध्ये आता नवीन संदेश पाठवता येत नाहीत. तुम्ही ती वाचू शकता.']],
  ['chat_private', ['Booking chats are private. Support can read one only while the booking is disputed.', 'बुकिंग चैट निजी हैं। सहायता टीम केवल विवाद के दौरान पढ़ सकती है।', 'बुकिंग चॅट खाजगी आहेत. सहाय्य टीम फक्त वादाच्या काळात वाचू शकते.']],
  ['not_found', ['This item no longer exists. Refresh and try again.', 'यह चीज़ अब मौजूद नहीं है। रीफ़्रेश करके फिर कोशिश करें।', 'ही गोष्ट आता अस्तित्वात नाही. रिफ्रेश करून पुन्हा प्रयत्न करा.']],
  ['unknown_skill', ['That skill is no longer offered. Choose another from the list.', 'यह कौशल अब उपलब्ध नहीं है। सूची से दूसरा चुनें।', 'हे कौशल्य आता उपलब्ध नाही. यादीतून दुसरे निवडा.']],
  ['unknown_locality', ['Choose a locality from the list.', 'सूची से इलाका चुनें।', 'यादीतून परिसर निवडा.']],
  ['case_locked', ['This application is already with the reviewers.', 'यह आवेदन पहले से समीक्षकों के पास है।', 'हा अर्ज आधीच परीक्षकांकडे आहे.']],
  ['version_conflict', ['This page is out of date. Refresh and try again.', 'यह पेज पुराना है। रीफ़्रेश करके फिर कोशिश करें।', 'हे पान जुने आहे. रिफ्रेश करून पुन्हा प्रयत्न करा.']],
  ['decision_conflict', ['Someone else updated this case. Refresh and try again.', 'किसी और ने यह मामला अपडेट किया। रीफ़्रेश करके फिर कोशिश करें।', 'दुसऱ्या कोणी हे प्रकरण अद्ययावत केले. रिफ्रेश करून पुन्हा प्रयत्न करा.']],
  ['invalid_decision', ['Every skill needs an outcome and a reason.', 'हर कौशल के लिए परिणाम और कारण चाहिए।', 'प्रत्येक कौशल्यासाठी निकाल आणि कारण हवे.']],
  ['nothing_to_pay', ['Nothing is due on this booking now.', 'इस बुकिंग पर अभी कुछ देय नहीं है।', 'या बुकिंगवर आत्ता काहीही देय नाही.']],
  ['online_payment_off', ['Online payment is not set up here. Pay in cash to the professional.', 'यहाँ ऑनलाइन भुगतान चालू नहीं है। पेशेवर को नकद दें।', 'येथे ऑनलाइन पेमेंट सुरू नाही. व्यावसायिकाला रोख द्या.']],
  ['use_online_payment', ['Use “Pay online” or pay in cash.', '“ऑनलाइन भुगतान” चुनें या नकद दें।', '“ऑनलाइन पैसे द्या” निवडा किंवा रोख द्या.']],
  ['payment_signature', ['We could not confirm this payment. If money left your account, it will be confirmed shortly or returned.', 'यह भुगतान पक्का नहीं हो सका। अगर पैसा कटा है तो जल्द पक्का होगा या लौटेगा।', 'हे पेमेंट पक्के करता आले नाही. पैसे कापले असल्यास लवकरच पक्के होतील किंवा परत मिळतील.']],
  ['payment_mismatch', ['The payment did not match this bill. Nothing was recorded; contact support if money left your account.', 'भुगतान इस बिल से मेल नहीं खाया। कुछ दर्ज नहीं हुआ; पैसा कटा हो तो सपोर्ट से संपर्क करें।', 'पेमेंट या बिलाशी जुळले नाही. काहीही नोंदवले नाही; पैसे कापले असल्यास सपोर्टशी संपर्क करा.']],
  ['payment_not_captured', ['The payment is not complete yet. Check again in a minute.', 'भुगतान अभी पूरा नहीं हुआ। एक मिनट बाद फिर देखें।', 'पेमेंट अजून पूर्ण झाले नाही. एका मिनिटाने पुन्हा पहा.']],
  ['payment_provider_error', ['The payment service had a problem. Try again, or pay in cash.', 'भुगतान सेवा में समस्या आई। फिर कोशिश करें या नकद दें।', 'पेमेंट सेवेत अडचण आली. पुन्हा प्रयत्न करा किंवा रोख द्या.']],
  ['payment_provider_unavailable', ['The payment service is not reachable right now. Try again, or pay in cash.', 'भुगतान सेवा अभी उपलब्ध नहीं है। फिर कोशिश करें या नकद दें।', 'पेमेंट सेवा आत्ता उपलब्ध नाही. पुन्हा प्रयत्न करा किंवा रोख द्या.']],
  ['no_receipt', ['A receipt is ready once the booking is paid.', 'बुकिंग का भुगतान होने पर रसीद मिलती है।', 'बुकिंगचे पैसे दिल्यावर पावती मिळते.']],
  ['payout_pending', ['This professional already has a payout waiting. Mark it paid or cancel it first.', 'इस पेशेवर का एक भुगतान पहले से बाकी है।', 'या व्यावसायिकाचे एक पेमेंट आधीच बाकी आहे.']],
  ['nothing_owed', ['Nothing is owed to this professional from online payments.', 'ऑनलाइन भुगतानों से इस पेशेवर का कुछ बकाया नहीं।', 'ऑनलाइन पेमेंटमधून या व्यावसायिकाचे काही देणे नाही.']],
  ['payout_state', ['This payout was already decided. Refresh the list.', 'इस भुगतान पर पहले ही निर्णय हो चुका है।', 'या पेमेंटवर आधीच निर्णय झाला आहे.']],
  ['account_suspended', ['This account is suspended by SkillSetu staff. To appeal within 14 days, write to support from the Contact page.', 'यह खाता SkillSetu स्टाफ़ ने निलंबित किया है। 14 दिनों में अपील के लिए संपर्क पेज से सहायता टीम को लिखें।', 'हे खाते SkillSetu कर्मचाऱ्यांनी निलंबित केले आहे. 14 दिवसांत अपील करण्यासाठी संपर्क पानावरून सहाय्य टीमला लिहा.']],
  ['physical_check_required', ['This trade needs a passed physical check before approval. Record the visit first.', 'स्वीकृति से पहले भौतिक जाँच ज़रूरी है।', 'मंजुरीपूर्वी प्रत्यक्ष तपासणी आवश्यक आहे.']],
  ['visit_open', ['A visit is already scheduled for this application. Record or cancel it first.', 'एक विज़िट पहले से तय है।', 'एक भेट आधीच ठरलेली आहे.']],
  ['visit_time', ['Choose a time from 7 days ago to 60 days ahead.', 'पिछले 7 दिनों से अगले 60 दिनों के बीच समय चुनें।', 'मागील 7 ते पुढील 60 दिवसांतील वेळ निवडा.']],
  ['visit_state', ['This visit was already recorded or cancelled. Refresh the case.', 'यह विज़िट पहले ही दर्ज या रद्द हो चुकी है।', 'ही भेट आधीच नोंदवली किंवा रद्द झाली आहे.']],
  ['case_state', ['Visits can be scheduled only while the application is open.', 'विज़िट केवल खुले आवेदन के लिए तय हो सकती है।', 'भेट फक्त खुल्या अर्जासाठी ठरवता येते.']],
  ['account_state', ['This account has already changed. Refresh to see its current status.', 'इस खाते की स्थिति बदल चुकी है।', 'या खात्याची स्थिती बदलली आहे.']],
  ['locality_exists', ['A locality with this code already exists.', 'इस कोड का इलाका पहले से है।', 'या कोडचा परिसर आधीच आहे.']],
  ['skill_exists', ['A skill with this code already exists.', 'इस कोड का कौशल पहले से है।', 'या कोडचे कौशल्य आधीच आहे.']],
  ['unavailable', ['The service is temporarily unavailable. Try again shortly.', 'सेवा अभी उपलब्ध नहीं है। थोड़ी देर में फिर कोशिश करें।', 'सेवा तात्पुरती उपलब्ध नाही. थोड्या वेळाने पुन्हा प्रयत्न करा.']],
  ['code_expired', ['This code has expired or was replaced by a newer one. Tap “Resend code” to get a fresh code.', 'यह कोड पुराना हो गया या नए कोड से बदल गया। नया कोड पाने के लिए “कोड फिर भेजें” दबाएँ।', 'हा कोड जुना झाला किंवा नव्या कोडने बदलला. नवा कोड मिळवण्यासाठी “कोड पुन्हा पाठवा” दाबा.']],
  ['code_wrong', ['That code is not right. Check the latest message and type all 6 digits.', 'यह कोड सही नहीं है। नया संदेश देखें और सभी 6 अंक लिखें।', 'हा कोड बरोबर नाही. नवीन संदेश पहा आणि सर्व 6 अंक लिहा.']],
  ['code_locked', ['Too many wrong codes. Tap “Resend code” to get a new one.', 'बहुत ज़्यादा गलत कोड। नया कोड पाने के लिए “कोड फिर भेजें” दबाएँ।', 'खूप चुकीचे कोड. नवा कोड मिळवण्यासाठी “कोड पुन्हा पाठवा” दाबा.']],
  ['delivery_failed', ['We could not send the code just now. Wait a moment and tap “Resend code”.', 'अभी कोड नहीं भेज सके। थोड़ा रुककर “कोड फिर भेजें” दबाएँ।', 'आत्ता कोड पाठवता आला नाही. थोडे थांबून “कोड पुन्हा पाठवा” दाबा.']],
]);
const fallback: [string, string, string] = ['Something went wrong. Please try again.', 'कुछ गलत हो गया। कृपया फिर कोशिश करें।', 'काहीतरी चुकले. कृपया पुन्हा प्रयत्न करा.'];
let language: 0 | 1 | 2 = 0;
/** The web app sets the page language once (SessionProvider); the staff console stays in English. */
export function setErrorLanguage(lang: 'en' | 'hi' | 'mr') {
  language = lang === 'hi' ? 1 : lang === 'mr' ? 2 : 0;
}
export function errorText(error: unknown) {
  const pick = (words: [string, string, string]) => words.at(language) ?? words[0];
  if (error instanceof ApiError) {
    const words = messages.get(error.reason);
    return words ? pick(words) : `${pick(fallback)} (${error.reason})`;
  }
  return pick(fallback);
}
/** Downloads a file from the API (a receipt PDF). Plain links cannot be used: the API checks the
 * page's origin on every request, so the file is fetched with the session cookie and saved from a blob. */
export async function downloadFile(origin: string, path: string, filename: string) {
  let response: Response;
  try {
    response = await fetch(origin.replace(/\/$/, '') + '/api/v1/auth' + path, { credentials: 'include' });
  } catch {
    throw new ApiError(0, 'network');
  }
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(response.status, payload?.error ?? 'request_failed');
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export { rupees } from './format.ts';
/** English date and time for the staff console; the web app uses when(iso, locale). */
export const dateTime = (iso: string) => when(iso, 'en');
