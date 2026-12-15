import express from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { setting } from './dispatch.ts';

// Guided help assistant (Phase F). A rule-based FAQ in English, Hindi and Marathi: keyword
// rules pick one topic and return a fixed answer with links to the right pages. It never
// gives medical or legal advice; those questions get a fixed refusal that points to 112/108
// or to a qualified person. Questions are not stored.
//
// Optional: when HELP_REPHRASE=on and the AI service has a local Ollama model, a FAQ answer
// may be reworded more naturally. The rewording must keep every number, add no links and stay
// in the page language, or the fixed answer is used. Safety, refusal and fallback answers are
// never reworded.

export type Locale = 'en' | 'hi' | 'mr';
type T3 = [string, string, string];
const pick = (t: T3, locale: Locale) => t.at(locale === 'en' ? 0 : locale === 'hi' ? 1 : 2) ?? t[0];

export const HELP_BOT_VERSION = 'help-faq-v1';

interface Topic {
  id: string;
  label: T3;
  /** Lower-case keywords, matched as whole words; a trailing * matches a word start (see score). */
  keywords: string[];
  answer: T3;
  links: { label: T3; path: string }[];
}

const TOPICS: Topic[] = [
  {
    id: 'book',
    label: ['How to book', 'बुक कैसे करें', 'बुक कसे करावे'],
    keywords: ['book*', 'appointment*', 'schedule*', 'hire', 'find a', 'need a', 'plumber*', 'electrician*', 'carpenter*', 'technician*', 'bula*', 'kaise book*', 'बुक*', 'बुला*', 'बोलव*', 'बोलाव*'],
    answer: [
      'Describe the problem in your own words on Find a professional, or choose a trade. Pick a verified professional and a free one-hour window, review the visit charge and price, then confirm. Your full address is shared only after a professional accepts.',
      'प्रोफ़ेशनल खोजें पेज पर अपने शब्दों में समस्या लिखें या सेवा चुनें। एक सत्यापित पेशेवर और खाली एक घंटे का समय चुनें, विज़िट शुल्क और कीमत देखें, फिर पक्का करें। आपका पूरा पता पेशेवर के स्वीकार करने के बाद ही दिखता है।',
      'व्यावसायिक शोधा पानावर स्वतःच्या शब्दांत समस्या लिहा किंवा सेवा निवडा. पडताळलेला व्यावसायिक आणि मोकळी एक तासाची वेळ निवडा, भेट शुल्क आणि किंमत पहा, मग निश्चित करा. तुमचा पूर्ण पत्ता व्यावसायिकाने स्वीकारल्यानंतरच दिसतो.',
    ],
    links: [
      { label: ['Find a professional', 'प्रोफ़ेशनल खोजें', 'व्यावसायिक शोधा'], path: '/find' },
      { label: ['How booking works', 'बुकिंग कैसे होती है', 'बुकिंग कसे होते'], path: '/help/how-to-book' },
    ],
  },
  {
    id: 'start_code',
    label: ['The start code', 'स्टार्ट कोड', 'स्टार्ट कोड'],
    keywords: ['start code', 'code', 'otp', 'pin', '4 digit', 'four digit', 'कोड*', 'ओटीपी', 'पिन'],
    answer: [
      'When a professional accepts, My bookings shows a 4-digit start code. Share it only in person, at your door; the professional types it to start the job. SkillSetu staff will never ask for it on the phone.',
      'पेशेवर के स्वीकार करते ही मेरी बुकिंग में 4 अंकों का स्टार्ट कोड दिखता है। इसे केवल दरवाज़े पर, आमने-सामने बताएँ; पेशेवर इसे डालकर काम शुरू करता है। स्किलसेतु स्टाफ़ फ़ोन पर यह कोड कभी नहीं माँगेगा।',
      'व्यावसायिकाने स्वीकारताच माझी बुकिंग मध्ये 4 अंकी स्टार्ट कोड दिसतो. तो फक्त दारात, प्रत्यक्ष सांगा; व्यावसायिक तो टाकून काम सुरू करतो. स्किलसेतू कर्मचारी फोनवर हा कोड कधीही मागणार नाहीत.',
    ],
    links: [
      { label: ['My bookings', 'मेरी बुकिंग', 'माझी बुकिंग'], path: '/bookings' },
      { label: ['About the start code', 'स्टार्ट कोड के बारे में', 'स्टार्ट कोडबद्दल'], path: '/help/start-code' },
    ],
  },
  {
    id: 'payment',
    label: ['Paying', 'भुगतान', 'पेमेंट'],
    keywords: ['pay*', 'upi', 'cash', 'bill*', 'money', 'price*', 'charge*', 'cost*', 'receipt*', 'paisa', 'paise', 'kitna', 'भुगतान*', 'पैस*', 'बिल*', 'यूपीआई', 'कीमत*', 'शुल्क*', 'पेमेंट*', 'किंमत*', 'भरायच*', 'रोख*', 'नकद*'],
    answer: [
      'You pay after the job, only for the bill lines you approved. Pay in cash or with the demo UPI button; in the pilot the UPI button is simulated and no money moves. You have {auto_complete_hours} hours to pay or raise a dispute.',
      'आप काम के बाद केवल मंज़ूर की गई बिल पंक्तियों का भुगतान करते हैं। नकद या डेमो UPI बटन से भुगतान करें; पायलट में UPI बटन नकली है और पैसा नहीं जाता। भुगतान करने या विवाद दर्ज करने के लिए आपके पास {auto_complete_hours} घंटे हैं।',
      'तुम्ही कामानंतर फक्त मंजूर केलेल्या बिल ओळींचे पैसे देता. रोख किंवा डेमो UPI बटणाने पैसे द्या; पायलटमध्ये UPI बटण नकली आहे आणि पैसे जात नाहीत. पैसे देण्यासाठी किंवा वाद नोंदवण्यासाठी तुमच्याकडे {auto_complete_hours} तास आहेत.',
    ],
    links: [
      { label: ['Paying for the job', 'काम का भुगतान', 'कामाचे पेमेंट'], path: '/help/payment' },
      { label: ['Prices and visit charge', 'कीमत और विज़िट शुल्क', 'किंमत आणि भेट शुल्क'], path: '/help/prices-and-visit-charge' },
    ],
  },
  {
    id: 'cancel',
    label: ['Cancelling', 'रद्द करना', 'रद्द करणे'],
    keywords: ['cancel*', 'reschedul*', 'late', 'not coming', 'did not come', 'no show', 'रद्द*', 'कैंसल*', 'देर*', 'नहीं आया', 'कॅन्सल*', 'उशीर*', 'आला नाही'],
    answer: [
      'Cancelling is free until the professional taps On my way, and free whenever they are more than {late_arrival_free_cancel_minutes} minutes late. After they set out, cancelling costs their visit charge; the cancel dialog shows the amount first.',
      'पेशेवर के “रास्ते में हूँ” दबाने तक रद्द करना मुफ़्त है, और उनके {late_arrival_free_cancel_minutes} मिनट से ज़्यादा देर होने पर भी मुफ़्त। निकलने के बाद रद्द करने पर उनका विज़िट शुल्क लगता है; रद्द करने का संवाद पहले राशि दिखाता है।',
      'व्यावसायिकाने “मी निघालो” दाबेपर्यंत रद्द करणे मोफत आहे, आणि त्यांना {late_arrival_free_cancel_minutes} मिनिटांपेक्षा जास्त उशीर झाल्यास तेव्हाही मोफत. निघाल्यानंतर रद्द केल्यास त्यांचे भेट शुल्क लागते; रद्द करण्याचा संवाद आधी रक्कम दाखवतो.',
    ],
    links: [
      { label: ['Cancelling and lateness', 'रद्द करना और देरी', 'रद्द करणे आणि उशीर'], path: '/help/cancellation' },
      { label: ['My bookings', 'मेरी बुकिंग', 'माझी बुकिंग'], path: '/bookings' },
    ],
  },
  {
    id: 'dispute',
    label: ['Disputes', 'विवाद', 'वाद'],
    keywords: ['disput*', 'complain*', 'wrong bill', 'overcharg*', 'bad work', 'poor work', 'refund*', 'not fixed', 'shikayat', 'शिकायत*', 'विवाद*', 'गलत बिल', 'तक्रार*', 'वाद', 'चुकीचे बिल'],
    answer: [
      'If something is wrong with the work or the bill, tap Raise a dispute on the booking before you pay, within {auto_complete_hours} hours of completion. Support replies within {dispute_first_response_hours} hours, and a person decides with a written reason. Support can read your booking chat only during a dispute.',
      'अगर काम या बिल में कुछ गलत है, तो भुगतान से पहले, काम पूरा होने के {auto_complete_hours} घंटे के अंदर बुकिंग पर “विवाद दर्ज करें” दबाएँ। सहायता टीम {dispute_first_response_hours} घंटे में जवाब देती है, और एक व्यक्ति लिखित कारण के साथ निर्णय लेता है। सहायता टीम आपकी बुकिंग चैट केवल विवाद के दौरान पढ़ सकती है।',
      'काम किंवा बिलात काही चूक असेल, तर पैसे देण्याआधी, काम पूर्ण झाल्यापासून {auto_complete_hours} तासांत बुकिंगवर “वाद नोंदवा” दाबा. सहाय्य टीम {dispute_first_response_hours} तासांत उत्तर देते, आणि एक व्यक्ती लेखी कारणासह निर्णय घेते. सहाय्य टीम तुमची बुकिंग चॅट फक्त वादाच्या काळात वाचू शकते.',
    ],
    links: [
      { label: ['Disputes', 'विवाद', 'वाद'], path: '/help/disputes' },
      { label: ['My bookings', 'मेरी बुकिंग', 'माझी बुकिंग'], path: '/bookings' },
    ],
  },
  {
    id: 'verification',
    label: ['Verification', 'सत्यापन', 'पडताळणी'],
    keywords: ['verif*', 'trust*', 'genuine', 'background check', 'safe to', 'real professional', 'bharosa', 'सत्याप*', 'भरोस*', 'जांच*', 'जाँच*', 'पडताळ*', 'विश्वास*'],
    answer: [
      'A trained reviewer confirms each skill separately, from the professional’s identity and short practice evidence. Automated checks can flag concerns, but they never approve or reject anyone. A professional is shown only for the trades where a skill was confirmed.',
      'एक प्रशिक्षित समीक्षक पेशेवर की पहचान और छोटे अभ्यास प्रमाण से हर कौशल अलग से पुष्ट करता है। स्वचालित जाँच चिंता बता सकती है, पर किसी को मंज़ूर या अस्वीकार नहीं करती। पेशेवर केवल उन्हीं सेवाओं में दिखता है जिनका कौशल पुष्ट हुआ है।',
      'प्रशिक्षित परीक्षक व्यावसायिकाची ओळख आणि छोट्या सराव पुराव्यावरून प्रत्येक कौशल्य स्वतंत्रपणे पडताळतो. स्वयंचलित तपासण्या शंका दाखवू शकतात, पण कोणालाही मंजूर किंवा नाकारत नाहीत. व्यावसायिक फक्त पडताळलेल्या कौशल्याच्या सेवांमध्येच दिसतो.',
    ],
    links: [{ label: ['How professionals are verified', 'पेशेवरों का सत्यापन कैसे होता है', 'व्यावसायिकांची पडताळणी कशी होते'], path: '/help/verification' }],
  },
  {
    id: 'sos',
    label: ['Safety and SOS', 'सुरक्षा और SOS', 'सुरक्षा आणि SOS'],
    keywords: ['sos', 'emergenc*', 'danger*', 'unsafe', 'harass*', 'threat*', 'abus*', 'fire', 'shock*', 'spark*', 'gas leak*', 'smell gas', 'smell of gas', 'accident*', 'help me', 'khatra', 'खतर*', 'आपात*', 'आग', 'करंट*', 'झटका', 'गैस*', 'परेशान', 'धोक*', 'आणीबाणी*', 'शॉक*', 'गॅस*', 'त्रास*'],
    answer: [
      'If you or anyone is in danger, call 112 now. SkillSetu is not an emergency service. Then use Report a problem / SOS on the booking: urgent safety reports go to the top of the support queue, and the other person does not see your report.',
      'अगर आप या कोई और खतरे में है, तो अभी 112 पर कॉल करें। स्किलसेतु आपात सेवा नहीं है। फिर बुकिंग पर “समस्या बताएँ / SOS” का उपयोग करें: ज़रूरी सुरक्षा रिपोर्ट सहायता कतार में सबसे ऊपर जाती है, और दूसरा व्यक्ति आपकी रिपोर्ट नहीं देखता।',
      'तुम्ही किंवा कोणी धोक्यात असल्यास, आत्ता 112 वर कॉल करा. स्किलसेतू आणीबाणी सेवा नाही. मग बुकिंगवर “समस्या कळवा / SOS” वापरा: तातडीचे सुरक्षा अहवाल सहाय्य रांगेत सर्वात वर जातात, आणि दुसरी व्यक्ती तुमचा अहवाल पाहत नाही.',
    ],
    links: [
      { label: ['Safety and SOS', 'सुरक्षा और SOS', 'सुरक्षा आणि SOS'], path: '/help/safety' },
      { label: ['My bookings', 'मेरी बुकिंग', 'माझी बुकिंग'], path: '/bookings' },
    ],
  },
  {
    id: 'chat',
    label: ['Messaging', 'संदेश', 'संदेश'],
    keywords: ['chat*', 'messag*', 'contact the', 'talk to the professional', 'phone number*', 'whatsapp', 'संदेश*', 'चैट*', 'मैसेज*', 'नंबर', 'चॅट*', 'मेसेज*'],
    answer: [
      'After a professional accepts, open Messages on the booking to chat with them. Phone numbers, e-mail addresses and UPI IDs are hidden automatically, so keep contact and payment inside SkillSetu. Support can read a chat only if a dispute is raised.',
      'पेशेवर के स्वीकार करने के बाद, उनसे बात करने के लिए बुकिंग पर “संदेश” खोलें। फ़ोन नंबर, ईमेल पते और UPI ID अपने आप छिप जाते हैं, इसलिए संपर्क और भुगतान स्किलसेतु के अंदर रखें। सहायता टीम चैट केवल विवाद दर्ज होने पर पढ़ सकती है।',
      'व्यावसायिकाने स्वीकारल्यानंतर, त्यांच्याशी बोलण्यासाठी बुकिंगवर “संदेश” उघडा. फोन नंबर, ईमेल पत्ते आणि UPI ID आपोआप लपतात, म्हणून संपर्क आणि पेमेंट स्किलसेतूमध्येच ठेवा. सहाय्य टीम चॅट फक्त वाद नोंदवल्यावर वाचू शकते.',
    ],
    links: [{ label: ['My bookings', 'मेरी बुकिंग', 'माझी बुकिंग'], path: '/bookings' }],
  },
  {
    id: 'become_pro',
    label: ['Work with SkillSetu', 'स्किलसेतु के साथ काम', 'स्किलसेतूसोबत काम'],
    keywords: ['become a professional', 'join', 'work with', 'register as', 'apply', 'earn*', 'job for me', 'kaam chahiye', 'पेशेवर बन*', 'काम चाहिए', 'जुड़*', 'काम हवे', 'सामील', 'अर्ज*'],
    answer: [
      'Create a professional account and fill in the skill application: identity, service area and a short practice video per skill. After a reviewer confirms at least one skill, set your visit charge, weekly hours and daily job limit, and matched jobs start arriving.',
      'पेशेवर खाता बनाएँ और कौशल आवेदन भरें: पहचान, सेवा क्षेत्र और हर कौशल का छोटा अभ्यास वीडियो। समीक्षक के कम से कम एक कौशल पुष्ट करने के बाद, विज़िट शुल्क, साप्ताहिक घंटे और रोज़ की काम सीमा तय करें, फिर मिलते काम आने लगते हैं।',
      'व्यावसायिक खाते तयार करा आणि कौशल्य अर्ज भरा: ओळख, सेवा क्षेत्र आणि प्रत्येक कौशल्याचा छोटा सराव व्हिडिओ. परीक्षकाने किमान एक कौशल्य पडताळल्यानंतर, भेट शुल्क, आठवड्याचे तास आणि रोजची काम मर्यादा ठरवा, मग जुळणारी कामे येऊ लागतात.',
    ],
    links: [
      { label: ['Becoming a professional', 'पेशेवर बनना', 'व्यावसायिक होणे'], path: '/help/become-a-professional' },
      { label: ['Skill application', 'कौशल आवेदन', 'कौशल्य अर्ज'], path: '/professional/application' },
    ],
  },
  {
    id: 'contact',
    label: ['Talk to a person', 'किसी व्यक्ति से बात', 'व्यक्तीशी बोला'],
    keywords: ['person', 'human', 'agent', 'support', 'customer care', 'helpline', 'call you', 'help request*', 'insaan', 'व्यक्ति', 'इंसान', 'सहायता', 'हेल्पलाइन', 'माणूस', 'व्यक्ती*', 'सहाय्य*'],
    answer: [
      'Open a help request and a member of the SkillSetu support team replies in writing. If it is about a booking, choose that booking so they can see its timeline. Urgent safety requests go to the top of the queue.',
      'सहायता अनुरोध खोलें और स्किलसेतु सहायता टीम का सदस्य लिखकर जवाब देगा। अगर यह किसी बुकिंग के बारे में है, तो वह बुकिंग चुनें ताकि वे उसकी समयरेखा देख सकें। ज़रूरी सुरक्षा अनुरोध कतार में सबसे ऊपर जाते हैं।',
      'मदत विनंती उघडा आणि स्किलसेतू सहाय्य टीमचा सदस्य लेखी उत्तर देईल. ती एखाद्या बुकिंगबद्दल असेल, तर ती बुकिंग निवडा म्हणजे त्यांना तिची कालरेषा दिसेल. तातडीच्या सुरक्षा विनंत्या रांगेत सर्वात वर जातात.',
    ],
    links: [{ label: ['Help requests', 'सहायता अनुरोध', 'मदत विनंत्या'], path: '/help/requests' }],
  },
];

const REFUSALS: { id: 'medical' | 'legal'; keywords: string[]; answer: T3; links: Topic['links'] }[] = [
  {
    id: 'medical',
    keywords: ['doctor*', 'medicin*', 'medical', 'hospital*', 'tablet*', 'treatment', 'first aid', 'injur*', 'bleed*', 'pain', 'ambulance', 'dawa*', 'davai', 'दवा*', 'डॉक्टर*', 'इलाज*', 'अस्पताल*', 'चोट*', 'औषध*', 'उपचार*', 'दवाखान*', 'जखम*', 'रुग्णवाहिका'],
    answer: [
      'I can’t give medical advice. If someone is hurt, call 112 now, or 108 for an ambulance, and follow what the operator tells you. Once everyone is safe, you can report what happened from the booking.',
      'मैं चिकित्सा सलाह नहीं दे सकता। अगर किसी को चोट लगी है, तो अभी 112 पर, या एम्बुलेंस के लिए 108 पर कॉल करें, और ऑपरेटर के बताए अनुसार करें। सब सुरक्षित होने के बाद, आप बुकिंग से घटना की रिपोर्ट कर सकते हैं।',
      'मी वैद्यकीय सल्ला देऊ शकत नाही. कोणी जखमी असल्यास, आत्ता 112 वर, किंवा रुग्णवाहिकेसाठी 108 वर कॉल करा, आणि ऑपरेटर सांगेल तसे करा. सगळे सुरक्षित झाल्यावर, तुम्ही बुकिंगमधून घटना कळवू शकता.',
    ],
    links: [{ label: ['Safety and SOS', 'सुरक्षा और SOS', 'सुरक्षा आणि SOS'], path: '/help/safety' }],
  },
  {
    id: 'legal',
    keywords: ['lawyer*', 'legal*', 'court*', 'sue', 'police case', 'fir', 'law', 'laws', 'advocate*', 'consumer forum', 'vakil', 'वकील*', 'कानून*', 'अदालत*', 'मुकदम*', 'कोर्ट*', 'कायद*', 'न्यायालय*', 'खटल*'],
    answer: [
      'I can’t give legal advice, and SkillSetu’s policies are drafts for an academic project, not legal advice. For a legal question, please speak to a qualified lawyer. For a problem with a booking, open a help request and a person will look at it.',
      'मैं कानूनी सलाह नहीं दे सकता, और स्किलसेतु की नीतियाँ एक शैक्षणिक परियोजना के मसौदे हैं, कानूनी सलाह नहीं। कानूनी प्रश्न के लिए कृपया किसी योग्य वकील से बात करें। बुकिंग की समस्या के लिए सहायता अनुरोध खोलें, एक व्यक्ति उसे देखेगा।',
      'मी कायदेशीर सल्ला देऊ शकत नाही, आणि स्किलसेतूची धोरणे शैक्षणिक प्रकल्पाचे मसुदे आहेत, कायदेशीर सल्ला नाही. कायदेशीर प्रश्नासाठी कृपया पात्र वकिलाशी बोला. बुकिंगच्या अडचणीसाठी मदत विनंती उघडा, एक व्यक्ती ती पाहील.',
    ],
    links: [{ label: ['Help requests', 'सहायता अनुरोध', 'मदत विनंत्या'], path: '/help/requests' }],
  },
];

const FALLBACK: T3 = [
  'Sorry, I didn’t understand that. I can help with booking, the start code, payment, cancelling, disputes, verification, messages and safety. Choose a topic below, or open a help request to ask a person.',
  'माफ़ कीजिए, मैं समझ नहीं पाया। मैं बुकिंग, स्टार्ट कोड, भुगतान, रद्द करना, विवाद, सत्यापन, संदेश और सुरक्षा में मदद कर सकता हूँ। नीचे कोई विषय चुनें, या किसी व्यक्ति से पूछने के लिए सहायता अनुरोध खोलें।',
  'माफ करा, मला समजले नाही. मी बुकिंग, स्टार्ट कोड, पेमेंट, रद्द करणे, वाद, पडताळणी, संदेश आणि सुरक्षा यांत मदत करू शकतो. खाली एखादा विषय निवडा, किंवा व्यक्तीला विचारण्यासाठी मदत विनंती उघडा.',
];

const fold = (s: string) => ' ' + s.normalize('NFC').toLocaleLowerCase('en-IN').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() + ' ';
/**
 * How strongly a keyword list matches: the total length of matched keywords, so longer phrases
 * win. Keywords match whole words; a trailing * matches the start of a word ("book*" matches
 * "booking"), so "pain" never matches "painter" and "आग" (fire) never matches "आगे" (ahead).
 */
function score(text: string, keywords: string[]) {
  let total = 0;
  for (const k of keywords) {
    const prefix = k.endsWith('*');
    const word = prefix ? k.slice(0, -1) : k;
    if (text.includes(' ' + word + (prefix ? '' : ' '))) total += word.length;
  }
  return total;
}

export type HelpMatch = { kind: 'faq' | 'safety' | 'refusal' | 'fallback'; topic: string | null };

/** Picks the answer for a question. Refusals come first, then safety, then the best-scoring topic. */
export function matchQuestion(question: string): HelpMatch {
  const text = fold(question);
  for (const r of REFUSALS) if (score(text, r.keywords)) return { kind: 'refusal', topic: r.id };
  const sos = TOPICS.find((t) => t.id === 'sos')!;
  if (score(text, sos.keywords)) return { kind: 'safety', topic: 'sos' };
  let best: Topic | null = null;
  let top = 0;
  for (const t of TOPICS) {
    const s = score(text, t.keywords);
    if (s > top) [best, top] = [t, s];
  }
  return best ? { kind: 'faq', topic: best.id } : { kind: 'fallback', topic: null };
}

const NUMBER = /\p{Nd}+/gu;
const DEVANAGARI = /[ऀ-ॿ]/gu;
const LETTER = /\p{L}/gu;
/**
 * Accepts a reworded answer only if it keeps exactly the original's numbers, adds no links
 * or contact details, stays near the original length, stays in the page's script and does
 * not stray into medical or legal words. Otherwise returns null and the fixed answer is used.
 */
export function acceptRephrase(original: string, candidate: string | null, locale: Locale): string | null {
  const c = (candidate ?? '').trim();
  if (!c || c.length < original.length * 0.5 || c.length > original.length * 1.6) return null;
  const nums = (s: string) => [...s.matchAll(NUMBER)].map((m) => m[0]).sort().join(',');
  if (nums(c) !== nums(original)) return null;
  if (/https?:|www\.|@|\[|\]|<|>/i.test(c)) return null;
  const letters = (c.match(LETTER) ?? []).length || 1;
  const deva = (c.match(DEVANAGARI) ?? []).length / letters;
  if (locale === 'en' ? deva > 0.05 : deva < 0.6) return null;
  const folded = fold(c);
  if (REFUSALS.some((r) => score(folded, r.keywords) > score(fold(original), r.keywords))) return null;
  return c;
}

export interface HelpBotOptions {
  pool: pg.Pool;
  /** Optional local-model rewording (HELP_REPHRASE=on); returns null when unavailable. */
  rephrase?: (text: string, locale: Locale) => Promise<string | null>;
}

const RULE_KEYS = ['auto_complete_hours', 'dispute_first_response_hours', 'late_arrival_free_cancel_minutes'] as const;
const RULE_DEFAULTS = new Map<string, number>([['auto_complete_hours', 24], ['dispute_first_response_hours', 24], ['late_arrival_free_cancel_minutes', 30]]);

export function helpBot({ pool, rephrase }: HelpBotOptions) {
  const router = express.Router();
  const localeOf = z.enum(['en', 'hi', 'mr']).default('en');
  const topicList = (locale: Locale) => TOPICS.map((t) => ({ id: t.id, label: pick(t.label, locale) }));
  const links = (list: Topic['links'], locale: Locale) => list.map((l) => ({ label: pick(l.label, locale), href: `/${locale}${l.path}` }));
  async function fill(text: string) {
    const values = await Promise.all(RULE_KEYS.map((k) => setting(pool, k, RULE_DEFAULTS.get(k) ?? 0)));
    return RULE_KEYS.reduce((s, k, i) => s.replaceAll(`{${k}}`, String(values.at(i))), text);
  }

  router.get('/help/assistant', (req, res) => {
    const locale = localeOf.parse(req.query.locale);
    res.json({ version: HELP_BOT_VERSION, rephraseAvailable: !!rephrase, topics: topicList(locale) });
  });

  router.post('/help/assistant', async (req, res) => {
    const d = z
      .strictObject({ locale: localeOf, question: z.string().trim().min(1).max(300).optional(), topic: z.string().max(40).optional() })
      .refine((x) => !!x.question !== !!x.topic, 'question_or_topic')
      .parse(req.body);
    const match: HelpMatch = d.topic
      ? (() => {
          const t = TOPICS.find((x) => x.id === d.topic);
          return t ? { kind: t.id === 'sos' ? 'safety' : 'faq', topic: t.id } : { kind: 'fallback', topic: null };
        })()
      : matchQuestion(d.question!);
    const locale = d.locale;
    let answer: string;
    let linkList: Topic['links'];
    if (match.kind === 'refusal') {
      const r = REFUSALS.find((x) => x.id === match.topic)!;
      [answer, linkList] = [pick(r.answer, locale), r.links];
    } else if (match.kind === 'fallback') {
      [answer, linkList] = [pick(FALLBACK, locale), [{ label: ['Help requests', 'सहायता अनुरोध', 'मदत विनंत्या'], path: '/help/requests' }]];
    } else {
      const t = TOPICS.find((x) => x.id === match.topic)!;
      [answer, linkList] = [await fill(pick(t.answer, locale)), t.links];
    }
    // Only ordinary FAQ answers may be reworded; safety and refusals stay word for word.
    let rephrased = false;
    if (rephrase && match.kind === 'faq') {
      const better = acceptRephrase(answer, await rephrase(answer, locale).catch(() => null), locale);
      if (better) [answer, rephrased] = [better, true];
    }
    res.json({
      kind: match.kind,
      topic: match.topic,
      answer,
      links: links(linkList, locale),
      rephrased,
      method: HELP_BOT_VERSION,
      suggestions: topicList(locale).filter((t) => t.id !== match.topic).slice(0, 4),
    });
  });

  return router;
}
