// Help centre articles (PRODUCT_BLUEPRINT §11). Each text is [English, Hindi, Marathi].
// Numbers that staff can change are written as {tokens} and filled from the live settings
// (see app/help-centre.tsx); the defaults below are only the first paint.
export type T3 = [string, string, string];
export interface HelpArticle {
  slug: string;
  topic: 'booking' | 'money' | 'after' | 'trust' | 'account';
  title: T3;
  summary: T3;
  body: T3[];
}

export const RULE_DEFAULTS: Record<string, number> = {
  late_arrival_free_cancel_minutes: 30,
  no_show_minutes: 45,
  auto_complete_hours: 24,
  rework_claim_days: 7,
  review_edit_hours: 48,
  slot_hold_minutes: 10,
  dispute_first_response_hours: 24,
  dispute_resolution_hours: 72,
  offer_window_scheduled_minutes: 30,
  max_offers_per_booking: 3,
  offer_window_asap_minutes: 10,
  // Derived from platform_fee_paise.
  platform_fee_rupees: 0,
};

export const helpTopics: { key: HelpArticle['topic']; title: T3 }[] = [
  { key: 'booking', title: ['Booking a visit', 'विज़िट बुक करना', 'भेट बुक करणे'] },
  { key: 'money', title: ['Prices and payment', 'कीमत और भुगतान', 'किंमत आणि पेमेंट'] },
  { key: 'after', title: ['After the visit', 'विज़िट के बाद', 'भेटीनंतर'] },
  { key: 'trust', title: ['Safety and trust', 'सुरक्षा और भरोसा', 'सुरक्षा आणि विश्वास'] },
  { key: 'account', title: ['Your account', 'आपका खाता', 'तुमचे खाते'] },
];

export const helpArticles: HelpArticle[] = [
  {
    slug: 'how-to-book', topic: 'booking',
    title: ['How to book a visit', 'विज़िट कैसे बुक करें', 'भेट कशी बुक करावी'],
    summary: ['Describe the problem, pick a free time, review the price and confirm.', 'समस्या बताएँ, खाली समय चुनें, कीमत देखें और पक्का करें।', 'समस्या सांगा, मोकळी वेळ निवडा, किंमत पहा आणि निश्चित करा.'],
    body: [
      ['Describe the problem in your own words on Find a professional, or choose a trade. Only professionals whose skill a reviewer confirmed for that trade are shown.', 'पेशेवर खोजें पर अपनी भाषा में समस्या लिखें या सेवा चुनें। केवल वे पेशेवर दिखते हैं जिनका उस सेवा का कौशल समीक्षक ने पुष्ट किया है।', 'व्यावसायिक शोधा येथे तुमच्या शब्दांत समस्या लिहा किंवा सेवा निवडा. ज्यांचे त्या सेवेचे कौशल्य परीक्षकाने निश्चित केले आहे तेच व्यावसायिक दिसतात.'],
      ['Choose a professional, or tap Book best match and we offer the job to one verified professional at a time, best match first, up to {max_offers_per_booking} of them.', 'पेशेवर चुनें, या सबसे उपयुक्त बुक करें दबाएँ; हम काम एक-एक करके सत्यापित पेशेवर को देते हैं, सबसे उपयुक्त पहले, अधिकतम {max_offers_per_booking} तक।', 'व्यावसायिक निवडा, किंवा सर्वोत्तम जुळणी बुक करा दाबा; आम्ही काम एकावेळी एका सत्यापित व्यावसायिकाला देतो, सर्वोत्तम आधी, जास्तीत जास्त {max_offers_per_booking} पर्यंत.'],
      ['Pick a one-hour window. Only times when someone is really free are shown. When you open the review step we hold that time for you for {slot_hold_minutes} minutes.', 'एक घंटे का समय चुनें। केवल वे समय दिखते हैं जब कोई सच में खाली है। जाँच वाले चरण पर हम वह समय {slot_hold_minutes} मिनट आपके लिए रोकते हैं।', 'एका तासाची वेळ निवडा. कोणी खरोखर मोकळे असेल तेव्हाच्या वेळा दिसतात. तपासणीच्या टप्प्यावर ती वेळ {slot_hold_minutes} मिनिटे तुमच्यासाठी राखून ठेवली जाते.'],
      ['Review the visit charge, the indicative labour price and the cancellation rules, then confirm. The full address is shared only after a professional accepts.', 'विज़िट शुल्क, अनुमानित मज़दूरी और रद्द करने के नियम देखें, फिर पक्का करें। पूरा पता पेशेवर के स्वीकार करने के बाद ही साझा होता है।', 'भेट शुल्क, अंदाजे मजुरी आणि रद्द करण्याचे नियम पहा, मग निश्चित करा. पूर्ण पत्ता व्यावसायिकाने स्वीकारल्यानंतरच दिसतो.'],
    ],
  },
  {
    slug: 'start-code', topic: 'booking',
    title: ['The start code', 'स्टार्ट कोड', 'स्टार्ट कोड'],
    summary: ['A 4-digit code you share only at your door, so work starts with the right person.', '4 अंकों का कोड जो आप केवल दरवाज़े पर बताते हैं, ताकि सही व्यक्ति काम शुरू करे।', '4 अंकी कोड जो तुम्ही फक्त दारात सांगता, म्हणजे योग्य व्यक्ती काम सुरू करते.'],
    body: [
      ['When a professional accepts, My bookings shows a 4-digit start code. Share it only in person, at your door.', 'पेशेवर के स्वीकार करते ही मेरी बुकिंग में 4 अंकों का स्टार्ट कोड दिखता है। इसे केवल दरवाज़े पर, आमने-सामने बताएँ।', 'व्यावसायिकाने स्वीकारताच माझी बुकिंगमध्ये 4 अंकी स्टार्ट कोड दिसतो. तो फक्त दारात, समोरासमोर सांगा.'],
      ['The professional types the code to start the job. After 5 wrong tries the job is locked and support helps.', 'पेशेवर कोड डालकर काम शुरू करते हैं। 5 गलत कोशिशों के बाद काम रुक जाता है और सहायता टीम मदद करती है।', 'व्यावसायिक कोड टाकून काम सुरू करतात. 5 चुकीच्या प्रयत्नांनंतर काम थांबते आणि सहाय्य टीम मदत करते.'],
      ['SkillSetu staff will never ask for your start code on the phone.', 'SkillSetu टीम कभी फ़ोन पर आपका स्टार्ट कोड नहीं माँगेगी।', 'SkillSetu टीम कधीही फोनवर तुमचा स्टार्ट कोड मागणार नाही.'],
    ],
  },
  {
    slug: 'prices-and-visit-charge', topic: 'money',
    title: ['Prices and the visit charge', 'कीमत और विज़िट शुल्क', 'किंमत आणि भेट शुल्क'],
    summary: ['Each trade has a visit-charge band and a price card. The visit charge is waived when the work is done.', 'हर सेवा का विज़िट शुल्क दायरा और कीमत सूची है। काम होने पर विज़िट शुल्क माफ़ होता है।', 'प्रत्येक सेवेचा भेट शुल्क पट्टा आणि दरपत्रक आहे. काम झाल्यास भेट शुल्क माफ होते.'],
    body: [
      ['Every professional sets a visit and inspection charge inside the band shown for the trade. You see it before you book.', 'हर पेशेवर सेवा के लिए दिखाए गए दायरे में विज़िट और जाँच शुल्क तय करते हैं। बुकिंग से पहले आप इसे देखते हैं।', 'प्रत्येक व्यावसायिक सेवेसाठी दाखवलेल्या पट्ट्यात भेट व तपासणी शुल्क ठरवतात. बुकिंगपूर्वी तुम्ही ते पाहता.'],
      ['If the professional does the work, the visit charge is waived. It is charged only when the visit ends without work.', 'अगर पेशेवर काम करते हैं तो विज़िट शुल्क माफ़ होता है। यह केवल तब लगता है जब बिना काम के विज़िट खत्म हो।', 'व्यावसायिकाने काम केल्यास भेट शुल्क माफ होते. काम न होता भेट संपली तरच ते आकारले जाते.'],
      ['Labour prices on the price card are indicative prices set by SkillSetu staff for the pilot. The professional confirms the price after seeing the work, and any parts or extra work are added line by line for your approval.', 'कीमत सूची में मज़दूरी पायलट के लिए SkillSetu टीम की तय अनुमानित कीमतें हैं। पेशेवर काम देखकर कीमत पक्की करते हैं और पुर्ज़े या अतिरिक्त काम हर पंक्ति में आपकी मंज़ूरी के लिए जुड़ते हैं।', 'दरपत्रकातील मजुरी पायलटसाठी SkillSetu टीमने ठरवलेल्या अंदाजे किमती आहेत. व्यावसायिक काम पाहून किंमत निश्चित करतात आणि सुटे भाग किंवा जादा काम ओळीने तुमच्या मंजुरीसाठी जोडले जाते.'],
    ],
  },
  {
    slug: 'cancellation', topic: 'booking',
    title: ['Cancelling and lateness', 'रद्द करना और देरी', 'रद्द करणे आणि उशीर'],
    summary: ['Free until the professional sets out, and free whenever they are late.', 'पेशेवर के निकलने तक मुफ़्त, और देर होने पर हमेशा मुफ़्त।', 'व्यावसायिक निघेपर्यंत मोफत, आणि उशीर झाल्यास नेहमी मोफत.'],
    body: [
      ['You can cancel free of charge before a professional accepts, and after they accept until they tap On my way.', 'पेशेवर के स्वीकार करने से पहले, और स्वीकार के बाद उनके रास्ते में हूँ दबाने तक आप मुफ़्त रद्द कर सकते हैं।', 'व्यावसायिकाने स्वीकारण्यापूर्वी, आणि स्वीकारल्यानंतर ते वाटेत आहे दाबेपर्यंत तुम्ही मोफत रद्द करू शकता.'],
      ['After they set out, cancelling costs their visit charge. The cancel dialog shows the amount before anything happens.', 'उनके निकलने के बाद रद्द करने पर उनका विज़िट शुल्क लगता है। रद्द करने वाला संदेश पहले ही राशि दिखाता है।', 'ते निघाल्यानंतर रद्द केल्यास त्यांचे भेट शुल्क लागते. रद्द करण्याचा संदेश आधीच रक्कम दाखवतो.'],
      ['If the professional is more than {late_arrival_free_cancel_minutes} minutes late, cancelling is free whatever the stage. If nobody has arrived {no_show_minutes} minutes after the start of the window, you can report it and search again or cancel, free.', 'अगर पेशेवर {late_arrival_free_cancel_minutes} मिनट से ज़्यादा देर से हैं तो रद्द करना हमेशा मुफ़्त है। समय शुरू होने के {no_show_minutes} मिनट बाद भी कोई न पहुँचे तो आप बता सकते हैं और मुफ़्त में दोबारा खोज या रद्द कर सकते हैं।', 'व्यावसायिक {late_arrival_free_cancel_minutes} मिनिटांपेक्षा जास्त उशिरा असल्यास रद्द करणे नेहमी मोफत आहे. वेळ सुरू झाल्यावर {no_show_minutes} मिनिटांनीही कोणी आले नाही तर तुम्ही कळवू शकता आणि मोफत पुन्हा शोधू किंवा रद्द करू शकता.'],
      ['If a professional cancels after accepting, the job is offered to another verified professional straight away.', 'अगर पेशेवर स्वीकार के बाद रद्द करें तो काम तुरंत दूसरे सत्यापित पेशेवर को दिया जाता है।', 'व्यावसायिकाने स्वीकारल्यानंतर रद्द केल्यास काम लगेच दुसऱ्या सत्यापित व्यावसायिकाला दिले जाते.'],
    ],
  },
  {
    slug: 'payment', topic: 'money',
    title: ['Paying for the job', 'काम का भुगतान', 'कामाचे पेमेंट'],
    summary: ['Pay after the job, only for the lines you approved.', 'काम के बाद, केवल मंज़ूर की गई पंक्तियों का भुगतान।', 'कामानंतर, फक्त मंजूर केलेल्या ओळींचे पेमेंट.'],
    body: [
      ['When the professional marks the job complete you see the final bill. Your bill is the sum of the lines you approved; nothing else is added.', 'पेशेवर के काम पूरा करने पर आपको अंतिम बिल दिखता है। बिल आपकी मंज़ूर की गई पंक्तियों का जोड़ है; और कुछ नहीं जुड़ता।', 'व्यावसायिकाने काम पूर्ण केल्यावर अंतिम बिल दिसते. बिल म्हणजे तुम्ही मंजूर केलेल्या ओळींची बेरीज; दुसरे काहीही जोडले जात नाही.'],
      ['Pay in cash or with the demo UPI button. In the pilot the UPI button is simulated and no money moves. If the professional records cash, you confirm it.', 'नकद या डेमो UPI बटन से भुगतान करें। पायलट में UPI बटन सिम्युलेटेड है, कोई पैसा नहीं जाता। अगर पेशेवर नकद दर्ज करें तो आप पुष्टि करते हैं।', 'रोख किंवा डेमो UPI बटणाने पैसे द्या. पायलटमध्ये UPI बटण सिम्युलेटेड आहे, पैसे जात नाहीत. व्यावसायिकाने रोख नोंदवल्यास तुम्ही पुष्टी करता.'],
      ['You have {auto_complete_hours} hours to pay or raise a dispute. After that the work counts as confirmed and, if it is unpaid, support follows up.', 'भुगतान या विवाद के लिए आपके पास {auto_complete_hours} घंटे हैं। उसके बाद काम पक्का माना जाता है और भुगतान न होने पर सहायता टीम संपर्क करती है।', 'पैसे देण्यासाठी किंवा तक्रारीसाठी तुमच्याकडे {auto_complete_hours} तास आहेत. त्यानंतर काम निश्चित मानले जाते आणि पेमेंट न झाल्यास सहाय्य टीम पाठपुरावा करते.'],
    ],
  },
  {
    slug: 'free-revisit', topic: 'after',
    title: ['Free revisit (rework)', 'मुफ़्त दोबारा विज़िट', 'मोफत पुन्हा भेट'],
    summary: ['If the same problem comes back within {rework_claim_days} days, ask for rework once.', '{rework_claim_days} दिनों में वही समस्या लौटे तो एक बार दोबारा काम माँगें।', '{rework_claim_days} दिवसांत तीच अडचण परत आली तर एकदा पुन्हा काम मागा.'],
    body: [
      ['From My bookings, tap Request rework on a closed job within {rework_claim_days} days and say what is wrong.', 'मेरी बुकिंग में बंद काम पर {rework_claim_days} दिनों के भीतर दोबारा काम माँगें दबाएँ और बताएँ क्या गलत है।', 'माझी बुकिंगमध्ये बंद कामावर {rework_claim_days} दिवसांत पुन्हा काम मागा दाबा आणि काय चुकले ते सांगा.'],
      ['The professional replies. If they decline, SkillSetu support reviews it and decides with a written reason.', 'पेशेवर जवाब देते हैं। अगर वे मना करें तो SkillSetu सहायता टीम देखती है और लिखित कारण के साथ निर्णय लेती है।', 'व्यावसायिक उत्तर देतात. त्यांनी नाकारल्यास SkillSetu सहाय्य टीम तपासते आणि लेखी कारणासह निर्णय घेते.'],
    ],
  },
  {
    slug: 'ratings', topic: 'after',
    title: ['Ratings and reviews', 'रेटिंग और समीक्षा', 'रेटिंग आणि अभिप्राय'],
    summary: ['Only paid, closed jobs can be reviewed. Reviews appear after both sides rate, or after 48 hours.', 'केवल भुगतान वाले बंद काम की समीक्षा हो सकती है। दोनों के रेटिंग देने पर या 48 घंटे बाद समीक्षा दिखती है।', 'फक्त पैसे दिलेल्या बंद कामाचा अभिप्राय देता येतो. दोघांनी रेटिंग दिल्यावर किंवा 48 तासांनी तो दिसतो.'],
    body: [
      ['After a closed, paid job you can rate the professional from 1 to 5. A rating of 2 or less asks for a reason, so the feedback is useful.', 'बंद और भुगतान वाले काम के बाद आप पेशेवर को 1 से 5 तक रेटिंग दे सकते हैं। 2 या कम रेटिंग पर कारण पूछा जाता है।', 'बंद व पैसे दिलेल्या कामानंतर तुम्ही व्यावसायिकाला 1 ते 5 रेटिंग देऊ शकता. 2 किंवा कमी रेटिंगसाठी कारण विचारले जाते.'],
      ['You can edit your review for {review_edit_hours} hours. It appears publicly once the professional has rated the visit too, or after 48 hours, whichever is first. The professional’s rating of you is private.', 'आप {review_edit_hours} घंटे तक समीक्षा बदल सकते हैं। पेशेवर के भी रेटिंग देने पर या 48 घंटे बाद, जो पहले हो, यह सार्वजनिक होती है। पेशेवर की आपके लिए रेटिंग निजी है।', 'तुम्ही {review_edit_hours} तास अभिप्राय बदलू शकता. व्यावसायिकानेही रेटिंग दिल्यावर किंवा 48 तासांनी, जे आधी होईल, तो सार्वजनिक होतो. व्यावसायिकाने तुम्हाला दिलेले रेटिंग खाजगी असते.'],
      ['New professionals start at a neutral score. We never show made-up ratings.', 'नए पेशेवर तटस्थ अंक से शुरू करते हैं। हम कभी बनावटी रेटिंग नहीं दिखाते।', 'नवीन व्यावसायिक तटस्थ गुणांपासून सुरू करतात. आम्ही कधीही खोटे रेटिंग दाखवत नाही.'],
    ],
  },
  {
    slug: 'disputes', topic: 'after',
    title: ['Disputes', 'विवाद', 'तक्रारी'],
    summary: ['Raise a dispute within {auto_complete_hours} hours of the job being completed. A person decides.', 'काम पूरा होने के {auto_complete_hours} घंटे में विवाद दर्ज करें। निर्णय एक व्यक्ति लेता है।', 'काम पूर्ण झाल्यापासून {auto_complete_hours} तासांत तक्रार नोंदवा. निर्णय एक व्यक्ती घेते.'],
    body: [
      ['If something is wrong with the work or the bill, tap Raise a dispute on the booking before you pay.', 'अगर काम या बिल में कुछ गलत है तो भुगतान से पहले बुकिंग पर विवाद दर्ज करें दबाएँ।', 'काम किंवा बिलात काही चुकले असल्यास पैसे देण्यापूर्वी बुकिंगवर तक्रार नोंदवा दाबा.'],
      ['Support replies within {dispute_first_response_hours} hours and aims to decide within {dispute_resolution_hours} hours, using the bill lines and the booking timeline. Every outcome has a written reason.', 'सहायता टीम {dispute_first_response_hours} घंटे में जवाब देती है और बिल की पंक्तियों और बुकिंग इतिहास से {dispute_resolution_hours} घंटे में निर्णय की कोशिश करती है। हर निर्णय का लिखित कारण होता है।', 'सहाय्य टीम {dispute_first_response_hours} तासांत उत्तर देते आणि बिलाच्या ओळी व बुकिंग इतिहासावरून {dispute_resolution_hours} तासांत निर्णय घेण्याचा प्रयत्न करते. प्रत्येक निर्णयाला लेखी कारण असते.'],
    ],
  },
  {
    slug: 'verification', topic: 'trust',
    title: ['How professionals are verified', 'पेशेवरों का सत्यापन कैसे होता है', 'व्यावसायिकांची पडताळणी कशी होते'],
    summary: ['A reviewer confirms each skill separately from identity and evidence. AI only gives hints.', 'समीक्षक पहचान और प्रमाण से हर कौशल अलग से पुष्ट करते हैं। AI केवल संकेत देता है।', 'परीक्षक ओळख आणि पुराव्यावरून प्रत्येक कौशल्य वेगळे निश्चित करतात. AI फक्त सूचना देते.'],
    body: [
      ['Professionals apply with their identity, service area and short practice evidence for each skill. Evidence is stored privately and encrypted.', 'पेशेवर अपनी पहचान, सेवा क्षेत्र और हर कौशल के छोटे अभ्यास प्रमाण के साथ आवेदन करते हैं। प्रमाण निजी और एन्क्रिप्टेड रहते हैं।', 'व्यावसायिक ओळख, सेवा क्षेत्र आणि प्रत्येक कौशल्याच्या छोट्या सरावाच्या पुराव्यासह अर्ज करतात. पुरावे खाजगी व एन्क्रिप्टेड ठेवले जातात.'],
      ['A trained reviewer confirms or rejects each skill with a recorded reason. Automated checks can flag concerns, but they never approve or reject anyone.', 'प्रशिक्षित समीक्षक हर कौशल को दर्ज कारण के साथ पुष्ट या अस्वीकार करते हैं। स्वचालित जाँच चिंता बता सकती है, पर कभी किसी को मंज़ूर या अस्वीकार नहीं करती।', 'प्रशिक्षित परीक्षक प्रत्येक कौशल्य नोंदवलेल्या कारणासह निश्चित किंवा नाकारतात. स्वयंचलित तपासणी शंका दाखवू शकते, पण कधीही कोणाला मंजूर किंवा नामंजूर करत नाही.'],
      ['A professional is shown only for the trades where a skill was confirmed.', 'पेशेवर केवल उन सेवाओं में दिखते हैं जिनका कौशल पुष्ट हुआ है।', 'व्यावसायिक फक्त ज्यांचे कौशल्य निश्चित झाले त्या सेवांमध्ये दिसतात.'],
    ],
  },
  {
    slug: 'safety', topic: 'trust',
    title: ['Safety and SOS', 'सुरक्षा और SOS', 'सुरक्षा आणि SOS'],
    summary: ['In danger, call 112 first. Then report it from the booking.', 'खतरे में पहले 112 पर कॉल करें। फिर बुकिंग से रिपोर्ट करें।', 'धोक्यात आधी 112 वर कॉल करा. मग बुकिंगमधून कळवा.'],
    body: [
      ['If you or anyone is in danger, call 112 straight away. SkillSetu is not an emergency service.', 'अगर आप या कोई और खतरे में है तो तुरंत 112 पर कॉल करें। SkillSetu आपातकालीन सेवा नहीं है।', 'तुम्ही किंवा कोणी धोक्यात असल्यास लगेच 112 वर कॉल करा. SkillSetu ही आपत्कालीन सेवा नाही.'],
      ['Then use Report a problem / SOS on the booking. Urgent safety reports go to the top of the support queue with a 1-hour target during support hours.', 'फिर बुकिंग पर समस्या / SOS का उपयोग करें। ज़रूरी सुरक्षा रिपोर्ट सहायता समय में 1 घंटे के लक्ष्य के साथ सबसे ऊपर जाती हैं।', 'मग बुकिंगवर अडचण / SOS वापरा. तातडीचे सुरक्षा अहवाल सहाय्य वेळेत 1 तासाच्या लक्ष्यासह सर्वात वर जातात.'],
      ['Reports are private: the other person does not see them.', 'रिपोर्ट निजी होती हैं: दूसरा व्यक्ति उन्हें नहीं देखता।', 'अहवाल खाजगी असतात: दुसरी व्यक्ती ते पाहत नाही.'],
    ],
  },
  {
    slug: 'account-and-privacy', topic: 'account',
    title: ['Account and privacy', 'खाता और गोपनीयता', 'खाते आणि गोपनीयता'],
    summary: ['What we keep, who sees it, and how long.', 'हम क्या रखते हैं, कौन देखता है, और कितने समय तक।', 'आम्ही काय ठेवतो, कोण पाहते आणि किती काळ.'],
    body: [
      ['Your full address is shown to a professional only after they accept your booking. Professionals see only your first name.', 'आपका पूरा पता पेशेवर को केवल बुकिंग स्वीकार करने के बाद दिखता है। पेशेवर केवल आपका पहला नाम देखते हैं।', 'तुमचा पूर्ण पत्ता व्यावसायिकाला बुकिंग स्वीकारल्यानंतरच दिसतो. व्यावसायिक फक्त तुमचे पहिले नाव पाहतात.'],
      ['Location points are deleted after 24 hours. Identity documents and evidence are never sent to an outside AI service, and Aadhaar numbers are stored masked to the last 4 digits.', 'लोकेशन 24 घंटे बाद हटा दी जाती है। पहचान दस्तावेज़ और प्रमाण कभी बाहरी AI सेवा को नहीं भेजे जाते, और आधार नंबर केवल आखिरी 4 अंकों तक रखा जाता है।', 'लोकेशन 24 तासांनी काढली जाते. ओळखपत्रे व पुरावे कधीही बाहेरील AI सेवेला पाठवले जात नाहीत, आणि आधार क्रमांक फक्त शेवटच्या 4 अंकांपर्यंत ठेवला जातो.'],
      ['Manage saved addresses and your details from Account. To close your account, open a help request.', 'सहेजे गए पते और जानकारी खाता में बदलें। खाता बंद करने के लिए सहायता अनुरोध खोलें।', 'जतन केलेले पत्ते व माहिती खाते मध्ये बदला. खाते बंद करण्यासाठी मदत विनंती उघडा.'],
    ],
  },
  {
    slug: 'become-a-professional', topic: 'account',
    title: ['Becoming a professional', 'पेशेवर बनना', 'व्यावसायिक होणे'],
    summary: ['Apply with your skills and evidence, set your hours, and receive matched jobs.', 'अपने कौशल और प्रमाण के साथ आवेदन करें, काम के घंटे तय करें और मिलते काम पाएँ।', 'कौशल्य व पुराव्यांसह अर्ज करा, कामाच्या वेळा ठरवा आणि जुळणारी कामे मिळवा.'],
    body: [
      ['Create a professional account and fill in the skill application: identity, service area and a short practice video per skill.', 'पेशेवर खाता बनाएँ और कौशल आवेदन भरें: पहचान, सेवा क्षेत्र और हर कौशल का छोटा अभ्यास वीडियो।', 'व्यावसायिक खाते तयार करा आणि कौशल्य अर्ज भरा: ओळख, सेवा क्षेत्र आणि प्रत्येक कौशल्याचा छोटा सराव व्हिडिओ.'],
      ['After a reviewer confirms at least one skill, set your visit charge inside the trade band, your weekly hours, a daily job limit and any time off.', 'समीक्षक के कम से कम एक कौशल पुष्ट करने के बाद सेवा दायरे में विज़िट शुल्क, साप्ताहिक घंटे, रोज़ की सीमा और छुट्टी तय करें।', 'परीक्षकाने किमान एक कौशल्य निश्चित केल्यावर सेवेच्या पट्ट्यात भेट शुल्क, साप्ताहिक वेळा, रोजची मर्यादा आणि सुट्टी ठरवा.'],
      ['Offers for scheduled jobs stay open for {offer_window_scheduled_minutes} minutes. Declining an offer never lowers your trust score.', 'तय समय वाले काम के प्रस्ताव {offer_window_scheduled_minutes} मिनट खुले रहते हैं। प्रस्ताव मना करने से आपका भरोसा अंक कभी नहीं घटता।', 'ठरलेल्या वेळेच्या कामांचे प्रस्ताव {offer_window_scheduled_minutes} मिनिटे उघडे राहतात. प्रस्ताव नाकारल्याने तुमचे विश्वास गुण कधीही कमी होत नाहीत.'],
    ],
  },
];

/** Replaces {setting_key} tokens with the given numbers; unknown tokens are left as they are. */
export function fillRules(text: string, rules: Record<string, number> = RULE_DEFAULTS) {
  return text.replace(/\{([a-z_]+)\}/g, (whole, key: string) => {
    const value = new Map(Object.entries(rules)).get(key);
    return value === undefined ? whole : String(value);
  });
}
