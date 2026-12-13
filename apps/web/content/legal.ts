// Legal pages (Phase Q7). Drafts for an academic project, not legal advice: every page says so.
// Each text is [English, Hindi, Marathi]; {tokens} are filled from the live settings like the
// help articles (content/help.ts). Statements here must match what the code does.
import type { T3 } from './help';

export interface LegalDoc { slug: string; updated: string; sections: { h: T3; p: T3[] }[] }

const contact: T3 = [
  'Questions or requests about this page: open a help request (topic "Account and privacy") or use the contact details on the Contact page.',
  'इस पेज के बारे में प्रश्न या अनुरोध: सहायता अनुरोध खोलें (विषय "खाता और गोपनीयता") या संपर्क पेज पर दी गई जानकारी का उपयोग करें।',
  'या पानाबद्दल प्रश्न किंवा विनंती: मदत विनंती उघडा (विषय "खाते आणि गोपनीयता") किंवा संपर्क पानावरील माहिती वापरा.',
];

export const legalDocs: LegalDoc[] = [
  {
    slug: 'terms', updated: '2026-12-13',
    sections: [
      { h: ['Who we are', 'हम कौन हैं', 'आम्ही कोण आहोत'], p: [
        ['SkillSetu is a final-year engineering project run as a pilot in Pune. It connects households with independent professionals whose skills a SkillSetu reviewer has checked. SkillSetu is not the employer of the professionals.', 'SkillSetu पुणे में पायलट के रूप में चल रहा एक अंतिम वर्ष का इंजीनियरिंग प्रोजेक्ट है। यह घरों को ऐसे स्वतंत्र पेशेवरों से जोड़ता है जिनके कौशल SkillSetu समीक्षक ने जाँचे हैं। SkillSetu पेशेवरों का नियोक्ता नहीं है।', 'SkillSetu हा पुण्यात पायलट म्हणून चालवलेला अंतिम वर्षाचा अभियांत्रिकी प्रकल्प आहे. तो घरांना अशा स्वतंत्र व्यावसायिकांशी जोडतो ज्यांची कौशल्ये SkillSetu परीक्षकाने तपासली आहेत. SkillSetu व्यावसायिकांचा नियोक्ता नाही.'],
      ] },
      { h: ['Your account', 'आपका खाता', 'तुमचे खाते'], p: [
        ['You need a verified email address and phone number to book or to work. Keep your password private. One person, one account.', 'बुकिंग या काम के लिए सत्यापित ईमेल और फ़ोन नंबर चाहिए। अपना पासवर्ड निजी रखें। एक व्यक्ति, एक खाता।', 'बुकिंग किंवा कामासाठी सत्यापित ईमेल आणि फोन नंबर लागतो. तुमचा पासवर्ड खाजगी ठेवा. एक व्यक्ती, एक खाते.'],
      ] },
      { h: ['Bookings and prices', 'बुकिंग और कीमत', 'बुकिंग आणि किंमत'], p: [
        ['A booking is a request for a visit at a chosen time. It is confirmed only when a professional accepts it. Labour prices on price cards are indicative; the professional confirms the price after seeing the work, and extra work or parts are added only with your approval.', 'बुकिंग चुने गए समय पर विज़िट का अनुरोध है। यह तभी पक्की होती है जब पेशेवर स्वीकार करें। कीमत सूची की मज़दूरी अनुमानित है; पेशेवर काम देखकर कीमत पक्की करते हैं, और अतिरिक्त काम या पुर्ज़े केवल आपकी मंज़ूरी से जुड़ते हैं।', 'बुकिंग म्हणजे निवडलेल्या वेळी भेटीची विनंती. व्यावसायिकाने स्वीकारल्यावरच ती निश्चित होते. दरपत्रकातील मजुरी अंदाजे आहे; व्यावसायिक काम पाहून किंमत निश्चित करतात, आणि जादा काम किंवा सुटे भाग फक्त तुमच्या मंजुरीने जोडले जातात.'],
        ['The platform fee, if any, is shown before you confirm. It is currently ₹{platform_fee_rupees}. Cancellation, payment and refund rules are on the Cancellation and refunds page.', 'प्लेटफ़ॉर्म शुल्क, यदि कोई हो, पक्का करने से पहले दिखाया जाता है। अभी यह ₹{platform_fee_rupees} है। रद्द करने, भुगतान और रिफ़ंड के नियम रद्दीकरण और रिफ़ंड पेज पर हैं।', 'प्लॅटफॉर्म शुल्क, असल्यास, निश्चित करण्यापूर्वी दाखवले जाते. सध्या ते ₹{platform_fee_rupees} आहे. रद्द करणे, पेमेंट आणि परताव्याचे नियम रद्दीकरण आणि परतावा पानावर आहेत.'],
      ] },
      { h: ['Payments in the pilot', 'पायलट में भुगतान', 'पायलटमधील पेमेंट'], p: [
        ['During the pilot no money moves through SkillSetu. The UPI button is a simulation. If you pay in cash, you pay the professional directly.', 'पायलट के दौरान SkillSetu के ज़रिए कोई पैसा नहीं जाता। UPI बटन एक सिम्युलेशन है। नकद देने पर आप सीधे पेशेवर को भुगतान करते हैं।', 'पायलटदरम्यान SkillSetu मार्फत पैसे जात नाहीत. UPI बटण सिम्युलेशन आहे. रोख दिल्यास तुम्ही थेट व्यावसायिकाला पैसे देता.'],
      ] },
      { h: ['Decisions by people', 'निर्णय लोग लेते हैं', 'निर्णय माणसे घेतात'], p: [
        ['Automated tools suggest a trade, rank matches and flag evidence for a reviewer. They never approve, reject, suspend or penalise anyone. Verification, disputes and penalties are decided by a person who records a reason.', 'स्वचालित टूल सेवा सुझाते हैं, मिलान क्रम देते हैं और समीक्षक के लिए प्रमाण चिह्नित करते हैं। वे कभी किसी को मंज़ूर, अस्वीकार, निलंबित या दंडित नहीं करते। सत्यापन, विवाद और दंड का निर्णय एक व्यक्ति कारण दर्ज करके लेता है।', 'स्वयंचलित साधने सेवा सुचवतात, जुळण्या क्रमाने लावतात आणि परीक्षकासाठी पुरावे चिन्हांकित करतात. ती कधीही कोणाला मंजूर, नामंजूर, निलंबित किंवा दंडित करत नाहीत. पडताळणी, तक्रारी आणि दंडाचा निर्णय एक व्यक्ती कारण नोंदवून घेते.'],
      ] },
      { h: ['Limits', 'सीमाएँ', 'मर्यादा'], p: [
        ['The work itself is done by the professional. If something goes wrong, raise a dispute or a help request and support will review it. In danger, call 112 first.', 'काम पेशेवर करते हैं। कुछ गलत हो तो विवाद या सहायता अनुरोध दर्ज करें, सहायता टीम देखेगी। खतरे में पहले 112 पर कॉल करें।', 'काम व्यावसायिक करतात. काही चुकल्यास तक्रार किंवा मदत विनंती नोंदवा, सहाय्य टीम तपासेल. धोक्यात आधी 112 वर कॉल करा.'],
        contact,
      ] },
    ],
  },
  {
    slug: 'privacy', updated: '2026-12-13',
    sections: [
      { h: ['What we collect', 'हम क्या एकत्र करते हैं', 'आम्ही काय गोळा करतो'], p: [
        ['Account details (name, email, phone), saved addresses, bookings and their history, messages in help requests, reviews and ratings. Professionals also give identity details, a service area and practice evidence for each skill.', 'खाते की जानकारी (नाम, ईमेल, फ़ोन), सहेजे पते, बुकिंग और उनका इतिहास, सहायता अनुरोधों के संदेश, समीक्षाएँ और रेटिंग। पेशेवर पहचान की जानकारी, सेवा क्षेत्र और हर कौशल का अभ्यास प्रमाण भी देते हैं।', 'खात्याची माहिती (नाव, ईमेल, फोन), जतन केलेले पत्ते, बुकिंग आणि त्यांचा इतिहास, मदत विनंत्यांमधील संदेश, अभिप्राय आणि रेटिंग. व्यावसायिक ओळखीची माहिती, सेवा क्षेत्र आणि प्रत्येक कौशल्याचा सरावाचा पुरावाही देतात.'],
      ] },
      { h: ['How we protect it', 'हम इसे कैसे सुरक्षित रखते हैं', 'आम्ही ती कशी सुरक्षित ठेवतो'], p: [
        ['Evidence is encrypted and kept in private storage. Aadhaar numbers are never stored in full: only the last 4 digits are kept. Identity documents, videos and audio are never sent to an outside AI service.', 'प्रमाण एन्क्रिप्ट करके निजी स्टोरेज में रखे जाते हैं। आधार नंबर कभी पूरा नहीं रखा जाता: केवल आखिरी 4 अंक रहते हैं। पहचान दस्तावेज़, वीडियो और ऑडियो कभी बाहरी AI सेवा को नहीं भेजे जाते।', 'पुरावे एन्क्रिप्ट करून खाजगी स्टोरेजमध्ये ठेवले जातात. आधार क्रमांक कधीही पूर्ण ठेवला जात नाही: फक्त शेवटचे 4 अंक ठेवले जातात. ओळखपत्रे, व्हिडिओ आणि ऑडिओ कधीही बाहेरील AI सेवेला पाठवले जात नाहीत.'],
        ['Use my location picks your nearest area inside your browser; the coordinates are not sent to us. If live location sharing is added later, location points will be deleted after 24 hours.', 'मेरी लोकेशन उपयोग करें आपके ब्राउज़र में ही नज़दीकी इलाका चुनता है; निर्देशांक हमें नहीं भेजे जाते। अगर बाद में लाइव लोकेशन जोड़ी गई, तो लोकेशन 24 घंटे बाद हटा दी जाएगी।', 'माझे लोकेशन वापरा तुमच्या ब्राउझरमध्येच जवळचा परिसर निवडते; निर्देशांक आम्हाला पाठवले जात नाहीत. नंतर थेट लोकेशन जोडल्यास, लोकेशन 24 तासांनी काढले जाईल.'],
      ] },
      { h: ['Who sees what', 'कौन क्या देखता है', 'कोण काय पाहते'], p: [
        ['A professional sees your first name, locality and problem when offered a job, and your full address only after accepting it. Customers see a professional’s name, confirmed skills, trust score and published reviews. Professionals’ ratings of customers and all help requests are private to SkillSetu staff. Staff names are not shown to you.', 'काम का प्रस्ताव मिलने पर पेशेवर आपका पहला नाम, इलाका और समस्या देखते हैं, और पूरा पता केवल स्वीकार करने के बाद। ग्राहक पेशेवर का नाम, पुष्ट कौशल, भरोसा अंक और प्रकाशित समीक्षाएँ देखते हैं। पेशेवरों की ग्राहकों को दी रेटिंग और सभी सहायता अनुरोध SkillSetu टीम तक निजी हैं। टीम के नाम आपको नहीं दिखाए जाते।', 'कामाचा प्रस्ताव मिळाल्यावर व्यावसायिक तुमचे पहिले नाव, परिसर आणि समस्या पाहतात, आणि पूर्ण पत्ता फक्त स्वीकारल्यानंतर. ग्राहक व्यावसायिकाचे नाव, निश्चित कौशल्ये, विश्वास गुण आणि प्रकाशित अभिप्राय पाहतात. व्यावसायिकांनी ग्राहकांना दिलेले रेटिंग आणि सर्व मदत विनंत्या SkillSetu टीमपुरत्या खाजगी असतात. टीममधील नावे तुम्हाला दाखवली जात नाहीत.'],
      ] },
      { h: ['Your choices and rights', 'आपके विकल्प और अधिकार', 'तुमचे पर्याय आणि अधिकार'], p: [
        ['You can see and correct your details and saved addresses in Account. To get a copy of your data or close your account, open a help request. An account with open bookings is closed after they finish; booking records then keep only anonymised references.', 'आप खाता में अपनी जानकारी और सहेजे पते देख और सुधार सकते हैं। अपने डेटा की प्रति या खाता बंद करने के लिए सहायता अनुरोध खोलें। खुली बुकिंग वाला खाता उनके पूरा होने के बाद बंद होता है; उसके बाद बुकिंग रिकॉर्ड में केवल गुमनाम संदर्भ रहते हैं।', 'तुम्ही खाते मध्ये तुमची माहिती आणि जतन केलेले पत्ते पाहू व दुरुस्त करू शकता. तुमच्या डेटाची प्रत किंवा खाते बंद करण्यासाठी मदत विनंती उघडा. उघडी बुकिंग असलेले खाते ती पूर्ण झाल्यावर बंद होते; त्यानंतर बुकिंग नोंदींमध्ये फक्त निनावी संदर्भ राहतात.'],
        ['This notice was written with India’s Digital Personal Data Protection Act, 2023 in mind. It has not had a legal review.', 'यह सूचना भारत के डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 को ध्यान में रखकर लिखी गई है। इसकी कानूनी समीक्षा नहीं हुई है।', 'ही सूचना भारताच्या डिजिटल वैयक्तिक डेटा संरक्षण अधिनियम, 2023 लक्षात घेऊन लिहिली आहे. तिचे कायदेशीर पुनरावलोकन झालेले नाही.'],
        contact,
      ] },
    ],
  },
  {
    slug: 'refunds', updated: '2026-12-13',
    sections: [
      { h: ['Cancelling a booking', 'बुकिंग रद्द करना', 'बुकिंग रद्द करणे'], p: [
        ['Free before a professional accepts, and after they accept until they tap On my way.', 'पेशेवर के स्वीकार करने से पहले, और स्वीकार के बाद उनके रास्ते में हूँ दबाने तक मुफ़्त।', 'व्यावसायिकाने स्वीकारण्यापूर्वी, आणि स्वीकारल्यानंतर ते वाटेत आहे दाबेपर्यंत मोफत.'],
        ['After they set out: their visit charge, shown in the cancel dialog before you confirm.', 'उनके निकलने के बाद: उनका विज़िट शुल्क, जो पक्का करने से पहले रद्द वाले संदेश में दिखता है।', 'ते निघाल्यानंतर: त्यांचे भेट शुल्क, जे निश्चित करण्यापूर्वी रद्द करण्याच्या संदेशात दिसते.'],
        ['Free at any stage if the professional is more than {late_arrival_free_cancel_minutes} minutes late. If nobody has arrived {no_show_minutes} minutes after the window starts, report it and search again or cancel, free.', 'अगर पेशेवर {late_arrival_free_cancel_minutes} मिनट से ज़्यादा देर से हैं तो किसी भी चरण पर मुफ़्त। समय शुरू होने के {no_show_minutes} मिनट बाद भी कोई न पहुँचे तो बताएँ और मुफ़्त में दोबारा खोजें या रद्द करें।', 'व्यावसायिक {late_arrival_free_cancel_minutes} मिनिटांपेक्षा जास्त उशिरा असल्यास कोणत्याही टप्प्यावर मोफत. वेळ सुरू झाल्यावर {no_show_minutes} मिनिटांनीही कोणी आले नाही तर कळवा आणि मोफत पुन्हा शोधा किंवा रद्द करा.'],
      ] },
      { h: ['When the professional cancels or you are not available', 'जब पेशेवर रद्द करें या आप उपलब्ध न हों', 'व्यावसायिकाने रद्द केल्यास किंवा तुम्ही उपलब्ध नसल्यास'], p: [
        ['If a professional cancels after accepting, the job is offered to another verified professional and you pay nothing extra.', 'अगर पेशेवर स्वीकार के बाद रद्द करें तो काम दूसरे सत्यापित पेशेवर को दिया जाता है और आपको कुछ अतिरिक्त नहीं देना होता।', 'व्यावसायिकाने स्वीकारल्यानंतर रद्द केल्यास काम दुसऱ्या सत्यापित व्यावसायिकाला दिले जाते आणि तुम्हाला काहीही जादा द्यावे लागत नाही.'],
        ['If the professional is at your door and cannot reach you, they may cancel after 15 minutes. Support decides whether the visit charge applies.', 'अगर पेशेवर आपके दरवाज़े पर हैं और आपसे संपर्क नहीं हो पा रहा, तो वे 15 मिनट बाद रद्द कर सकते हैं। विज़िट शुल्क लगेगा या नहीं, यह सहायता टीम तय करती है।', 'व्यावसायिक तुमच्या दारात असून तुमच्याशी संपर्क होत नसल्यास, ते 15 मिनिटांनी रद्द करू शकतात. भेट शुल्क लागेल की नाही हे सहाय्य टीम ठरवते.'],
      ] },
      { h: ['Paying and disputes', 'भुगतान और विवाद', 'पेमेंट आणि तक्रारी'], p: [
        ['You pay after the job for the lines you approved. The visit charge is waived when the work is done. You have {auto_complete_hours} hours after completion to pay or raise a dispute; after that the work counts as confirmed.', 'आप काम के बाद मंज़ूर की गई पंक्तियों का भुगतान करते हैं। काम होने पर विज़िट शुल्क माफ़ होता है। पूरा होने के बाद भुगतान या विवाद के लिए {auto_complete_hours} घंटे हैं; उसके बाद काम पक्का माना जाता है।', 'तुम्ही कामानंतर मंजूर केलेल्या ओळींचे पैसे देता. काम झाल्यास भेट शुल्क माफ होते. पूर्ण झाल्यानंतर पैसे देण्यासाठी किंवा तक्रारीसाठी {auto_complete_hours} तास आहेत; त्यानंतर काम निश्चित मानले जाते.'],
        ['Support replies to a dispute within {dispute_first_response_hours} hours and aims to decide within {dispute_resolution_hours} hours, with a written reason.', 'सहायता टीम विवाद पर {dispute_first_response_hours} घंटे में जवाब देती है और लिखित कारण के साथ {dispute_resolution_hours} घंटे में निर्णय की कोशिश करती है।', 'सहाय्य टीम तक्रारीला {dispute_first_response_hours} तासांत उत्तर देते आणि लेखी कारणासह {dispute_resolution_hours} तासांत निर्णय घेण्याचा प्रयत्न करते.'],
      ] },
      { h: ['Free revisit and refunds', 'मुफ़्त दोबारा विज़िट और रिफ़ंड', 'मोफत पुन्हा भेट आणि परतावा'], p: [
        ['If the same problem returns within {rework_claim_days} days of a closed job, you can ask for rework once. If the professional declines, support decides.', 'बंद काम के {rework_claim_days} दिनों में वही समस्या लौटे तो आप एक बार दोबारा काम माँग सकते हैं। पेशेवर मना करें तो सहायता टीम तय करती है।', 'बंद कामाच्या {rework_claim_days} दिवसांत तीच अडचण परत आल्यास तुम्ही एकदा पुन्हा काम मागू शकता. व्यावसायिकाने नाकारल्यास सहाय्य टीम ठरवते.'],
        ['During the pilot no money moves through SkillSetu, so there are no card or UPI refunds to process. If support decides that cash should be returned, it records the decision and arranges it with the professional.', 'पायलट के दौरान SkillSetu के ज़रिए कोई पैसा नहीं जाता, इसलिए कार्ड या UPI रिफ़ंड नहीं होते। अगर सहायता टीम तय करे कि नकद लौटाना चाहिए, तो वह निर्णय दर्ज करके पेशेवर के साथ इसकी व्यवस्था करती है।', 'पायलटदरम्यान SkillSetu मार्फत पैसे जात नाहीत, त्यामुळे कार्ड किंवा UPI परतावे नसतात. रोख परत करावी असे सहाय्य टीमने ठरवल्यास, ती निर्णय नोंदवून व्यावसायिकासोबत व्यवस्था करते.'],
        contact,
      ] },
    ],
  },
  {
    slug: 'partner-terms', updated: '2026-12-13',
    sections: [
      { h: ['Joining', 'जुड़ना', 'सामील होणे'], p: [
        ['You work as an independent professional. You apply with your identity, service area and practice evidence for each skill. A reviewer confirms or rejects each skill separately, with a reason. You are offered jobs only in trades where a skill is confirmed.', 'आप स्वतंत्र पेशेवर के रूप में काम करते हैं। आप पहचान, सेवा क्षेत्र और हर कौशल के अभ्यास प्रमाण के साथ आवेदन करते हैं। समीक्षक हर कौशल को अलग से, कारण के साथ, पुष्ट या अस्वीकार करते हैं। काम केवल उन सेवाओं में मिलते हैं जिनका कौशल पुष्ट है।', 'तुम्ही स्वतंत्र व्यावसायिक म्हणून काम करता. तुम्ही ओळख, सेवा क्षेत्र आणि प्रत्येक कौशल्याच्या सरावाच्या पुराव्यासह अर्ज करता. परीक्षक प्रत्येक कौशल्य स्वतंत्रपणे, कारणासह, निश्चित किंवा नामंजूर करतात. कामे फक्त निश्चित कौशल्याच्या सेवांमध्ये मिळतात.'],
      ] },
      { h: ['Prices', 'कीमतें', 'किंमती'], p: [
        ['You set your visit charge inside the band shown for the trade. It is waived when you do the work. Price cards show indicative labour prices; confirm the price after seeing the work, and add parts or extra work as lines the customer approves. SkillSetu takes no commission during the pilot.', 'आप सेवा के दायरे में अपना विज़िट शुल्क तय करते हैं। काम करने पर यह माफ़ होता है। कीमत सूची अनुमानित मज़दूरी दिखाती है; काम देखकर कीमत पक्की करें, और पुर्ज़े या अतिरिक्त काम ग्राहक की मंज़ूरी वाली पंक्तियों में जोड़ें। पायलट के दौरान SkillSetu कोई कमीशन नहीं लेता।', 'तुम्ही सेवेच्या पट्ट्यात तुमचे भेट शुल्क ठरवता. काम केल्यास ते माफ होते. दरपत्रक अंदाजे मजुरी दाखवते; काम पाहून किंमत निश्चित करा, आणि सुटे भाग किंवा जादा काम ग्राहक मंजूर करेल अशा ओळींमध्ये जोडा. पायलटदरम्यान SkillSetu कोणतेही कमिशन घेत नाही.'],
      ] },
      { h: ['Offers and your time', 'प्रस्ताव और आपका समय', 'प्रस्ताव आणि तुमचा वेळ'], p: [
        ['Set your working hours, a daily job limit and time off; you are offered only times you are free. Offers stay open for {offer_window_scheduled_minutes} minutes ({offer_window_asap_minutes} minutes for as-soon-as-possible jobs). Declining an offer never lowers your trust score.', 'अपने काम के घंटे, रोज़ की सीमा और छुट्टी तय करें; आपको केवल खाली समय के प्रस्ताव मिलते हैं। प्रस्ताव {offer_window_scheduled_minutes} मिनट खुले रहते हैं (जल्द-से-जल्द वाले काम के लिए {offer_window_asap_minutes} मिनट)। प्रस्ताव मना करने से भरोसा अंक कभी नहीं घटता।', 'तुमच्या कामाच्या वेळा, रोजची मर्यादा आणि सुट्टी ठरवा; तुम्हाला फक्त मोकळ्या वेळेचे प्रस्ताव मिळतात. प्रस्ताव {offer_window_scheduled_minutes} मिनिटे उघडे राहतात (लवकरात लवकर कामांसाठी {offer_window_asap_minutes} मिनिटे). प्रस्ताव नाकारल्याने विश्वास गुण कधीही कमी होत नाहीत.'],
        ['Cancelling after accepting, arriving more than {late_arrival_free_cancel_minutes} minutes late and not arriving are recorded on the booking. Support reviews patterns; nothing is penalised automatically.', 'स्वीकार के बाद रद्द करना, {late_arrival_free_cancel_minutes} मिनट से ज़्यादा देर से पहुँचना और न पहुँचना बुकिंग पर दर्ज होता है। सहायता टीम पैटर्न देखती है; कुछ भी स्वचालित रूप से दंडित नहीं होता।', 'स्वीकारल्यानंतर रद्द करणे, {late_arrival_free_cancel_minutes} मिनिटांपेक्षा जास्त उशिरा पोहोचणे आणि न पोहोचणे बुकिंगवर नोंदवले जाते. सहाय्य टीम नमुने तपासते; काहीही स्वयंचलितपणे दंडित होत नाही.'],
      ] },
      { h: ['At the job', 'काम पर', 'कामावर'], p: [
        ['Start only with the customer’s start code. If the customer is not available, tap Customer not available after arriving; you may cancel 15 minutes later and support decides about the visit charge. Record cash honestly; the customer confirms it.', 'काम केवल ग्राहक के स्टार्ट कोड से शुरू करें। ग्राहक उपलब्ध न हों तो पहुँचने के बाद ग्राहक उपलब्ध नहीं दबाएँ; आप 15 मिनट बाद रद्द कर सकते हैं और विज़िट शुल्क सहायता टीम तय करती है। नकद ईमानदारी से दर्ज करें; ग्राहक पुष्टि करते हैं।', 'काम फक्त ग्राहकाच्या स्टार्ट कोडने सुरू करा. ग्राहक उपलब्ध नसल्यास पोहोचल्यानंतर ग्राहक उपलब्ध नाही दाबा; तुम्ही 15 मिनिटांनी रद्द करू शकता आणि भेट शुल्क सहाय्य टीम ठरवते. रोख प्रामाणिकपणे नोंदवा; ग्राहक पुष्टी करतात.'],
        ['Customers’ full addresses are for the job only. Do not share or keep them, and follow the Community guidelines.', 'ग्राहकों के पूरे पते केवल काम के लिए हैं। इन्हें साझा न करें या न रखें, और समुदाय दिशानिर्देशों का पालन करें।', 'ग्राहकांचे पूर्ण पत्ते फक्त कामासाठी आहेत. ते शेअर करू नका किंवा ठेवू नका, आणि समुदाय मार्गदर्शक तत्त्वे पाळा.'],
        contact,
      ] },
    ],
  },
  {
    slug: 'community', updated: '2026-12-13',
    sections: [
      { h: ['Respect', 'सम्मान', 'आदर'], p: [
        ['Treat each other with respect. No harassment, threats or discrimination on the basis of religion, caste, gender, language or any other personal trait.', 'एक-दूसरे से सम्मान से पेश आएँ। धर्म, जाति, लिंग, भाषा या किसी अन्य व्यक्तिगत आधार पर उत्पीड़न, धमकी या भेदभाव नहीं।', 'एकमेकांशी आदराने वागा. धर्म, जात, लिंग, भाषा किंवा इतर कोणत्याही वैयक्तिक कारणावरून छळ, धमक्या किंवा भेदभाव नाही.'],
      ] },
      { h: ['Honest reviews', 'ईमानदार समीक्षा', 'प्रामाणिक अभिप्राय'], p: [
        ['Review only work you received. Describe what happened, not the person. Do not offer or ask for anything in exchange for a rating. Ratings of 2 or less need a reason.', 'केवल उसी काम की समीक्षा करें जो आपको मिला। व्यक्ति के बारे में नहीं, जो हुआ उसके बारे में लिखें। रेटिंग के बदले कुछ न दें या माँगें। 2 या कम रेटिंग के लिए कारण चाहिए।', 'फक्त मिळालेल्या कामाचा अभिप्राय द्या. व्यक्तीबद्दल नव्हे, काय घडले त्याबद्दल लिहा. रेटिंगच्या बदल्यात काहीही देऊ किंवा मागू नका. 2 किंवा कमी रेटिंगसाठी कारण लागते.'],
      ] },
      { h: ['Privacy and safety', 'गोपनीयता और सुरक्षा', 'गोपनीयता आणि सुरक्षा'], p: [
        ['Never share someone else’s address, phone number, identity documents or private video. Do not record people without their consent. In danger, call 112 first, then report it from the booking.', 'किसी और का पता, फ़ोन नंबर, पहचान दस्तावेज़ या निजी वीडियो कभी साझा न करें। किसी की सहमति के बिना रिकॉर्ड न करें। खतरे में पहले 112 पर कॉल करें, फिर बुकिंग से रिपोर्ट करें।', 'दुसऱ्याचा पत्ता, फोन नंबर, ओळखपत्रे किंवा खाजगी व्हिडिओ कधीही शेअर करू नका. संमतीशिवाय कोणाचे रेकॉर्डिंग करू नका. धोक्यात आधी 112 वर कॉल करा, मग बुकिंगमधून कळवा.'],
      ] },
      { h: ['How we act on reports', 'हम रिपोर्ट पर कैसे कार्य करते हैं', 'आम्ही अहवालांवर कशी कारवाई करतो'], p: [
        ['Reports are private. A person reviews each report and records what was decided and why. Automated signals only help decide what to look at first.', 'रिपोर्ट निजी होती हैं। एक व्यक्ति हर रिपोर्ट देखता है और निर्णय व कारण दर्ज करता है। स्वचालित संकेत केवल यह तय करने में मदद करते हैं कि पहले क्या देखना है।', 'अहवाल खाजगी असतात. एक व्यक्ती प्रत्येक अहवाल तपासते आणि निर्णय व कारण नोंदवते. स्वयंचलित संकेत फक्त आधी काय पाहायचे ते ठरवण्यास मदत करतात.'],
        contact,
      ] },
    ],
  },
  {
    slug: 'cookies', updated: '2026-12-13',
    sections: [
      { h: ['Cookies', 'कुकीज़', 'कुकीज'], p: [
        ['When you sign in, SkillSetu sets one session cookie. It is HTTP-only, so page scripts cannot read it, and it ends when you sign out or the session expires. There are no advertising or analytics cookies.', 'साइन इन करने पर SkillSetu एक सेशन कुकी सेट करता है। यह HTTP-only है, इसलिए पेज की स्क्रिप्ट इसे नहीं पढ़ सकतीं, और साइन आउट या सेशन खत्म होने पर यह समाप्त हो जाती है। कोई विज्ञापन या एनालिटिक्स कुकी नहीं है।', 'साइन इन केल्यावर SkillSetu एक सेशन कुकी सेट करते. ती HTTP-only आहे, त्यामुळे पानाच्या स्क्रिप्ट ती वाचू शकत नाहीत, आणि साइन आउट केल्यावर किंवा सेशन संपल्यावर ती संपते. जाहिरात किंवा अॅनालिटिक्स कुकीज नाहीत.'],
      ] },
      { h: ['Storage on your device', 'आपके डिवाइस पर स्टोरेज', 'तुमच्या डिव्हाइसवरील स्टोरेज'], p: [
        ['Your chosen area is saved in this browser so you do not have to pick it again. The offline page can be cached by the service worker. The language comes from the page address, not a cookie.', 'आपका चुना इलाका इसी ब्राउज़र में सहेजा जाता है ताकि दोबारा न चुनना पड़े। ऑफ़लाइन पेज सर्विस वर्कर द्वारा कैश हो सकता है। भाषा पेज के पते से आती है, कुकी से नहीं।', 'तुम्ही निवडलेला परिसर याच ब्राउझरमध्ये जतन केला जातो म्हणजे पुन्हा निवडावा लागत नाही. ऑफलाइन पान सर्व्हिस वर्करद्वारे कॅश होऊ शकते. भाषा पानाच्या पत्त्यावरून येते, कुकीमधून नाही.'],
        ['To remove all of it, sign out and clear this site’s data in your browser settings.', 'सब हटाने के लिए साइन आउट करें और ब्राउज़र सेटिंग में इस साइट का डेटा साफ़ करें।', 'सर्व काढण्यासाठी साइन आउट करा आणि ब्राउझर सेटिंग्जमध्ये या साइटचा डेटा साफ करा.'],
        contact,
      ] },
    ],
  },
];
