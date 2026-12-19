// Booking history in the page language (Phase I). The API stores each event under a fixed English
// name; this maps every name it writes to English, Hindi and Marathi. An unknown name (from a
// future API) is shown as stored rather than hidden.
type T = (en: string, hi: string, mr: string) => string;
const EVENTS: [string, string, string, string][] = [
  ['Requested', 'Requested', 'अनुरोध भेजा', 'विनंती पाठवली'],
  ['New job offer', 'Offered to a professional', 'पेशेवर को प्रस्ताव भेजा', 'व्यावसायिकाला प्रस्ताव पाठवला'],
  ['Offer declined', 'Offer declined', 'प्रस्ताव अस्वीकार', 'प्रस्ताव नाकारला'],
  ['Offer expired', 'Offer expired', 'प्रस्ताव की समय-सीमा खत्म', 'प्रस्तावाची मुदत संपली'],
  ['Searching again', 'Searching again', 'फिर से खोज', 'पुन्हा शोध'],
  ['No professional accepted in time', 'No professional accepted in time', 'समय पर किसी ने स्वीकार नहीं किया', 'वेळेत कोणी स्वीकारले नाही'],
  ['Accepted', 'Accepted', 'स्वीकार किया', 'स्वीकारले'],
  ['Declined', 'Declined', 'अस्वीकार किया', 'नाकारले'],
  ['Rescheduled', 'Rescheduled', 'समय बदला', 'वेळ बदलली'],
  ['On the way', 'On the way', 'रास्ते में', 'वाटेत'],
  ['Sharing live location until arrival', 'Sharing live location until arrival', 'पहुँचने तक लाइव लोकेशन साझा', 'पोहोचेपर्यंत थेट स्थान शेअर'],
  ['Simulated travel started (demo, not real GPS)', 'Simulated travel started (demo, not real GPS)', 'नकली यात्रा शुरू (डेमो, असली GPS नहीं)', 'नकली प्रवास सुरू (डेमो, खरा GPS नाही)'],
  ['Arrived at the address', 'Arrived at the address', 'पते पर पहुँचे', 'पत्त्यावर पोहोचले'],
  ['Work started (start code verified)', 'Work started (start code verified)', 'काम शुरू (स्टार्ट कोड जाँचा)', 'काम सुरू (स्टार्ट कोड तपासला)'],
  ['Extra work proposed', 'Extra work proposed', 'अतिरिक्त काम का प्रस्ताव', 'अतिरिक्त कामाचा प्रस्ताव'],
  ['Extra work approved', 'Extra work approved', 'अतिरिक्त काम मंज़ूर', 'अतिरिक्त काम मंजूर'],
  ['Extra work declined', 'Extra work declined', 'अतिरिक्त काम अस्वीकार', 'अतिरिक्त काम नाकारले'],
  ['Work completed', 'Work completed', 'काम पूरा', 'काम पूर्ण'],
  ['Professional recorded cash received', 'Professional recorded cash received', 'पेशेवर ने नकद मिलना दर्ज किया', 'व्यावसायिकाने रोख मिळाल्याची नोंद केली'],
  ['Auto-confirmed: payment due', 'Confirmed automatically: payment due', 'अपने-आप पुष्टि: भुगतान बाकी', 'आपोआप पुष्टी: पैसे बाकी'],
  ['Auto-confirmed: cash recorded by the professional', 'Confirmed automatically: cash recorded by the professional', 'अपने-आप पुष्टि: पेशेवर ने नकद दर्ज किया', 'आपोआप पुष्टी: व्यावसायिकाने रोख नोंदवली'],
  ['Paid in cash', 'Paid in cash', 'नकद भुगतान', 'रोख दिले'],
  ['Paid (simulated UPI, no money moved)', 'Paid (simulated UPI, no money moved)', 'भुगतान (नकली UPI, कोई पैसा नहीं गया)', 'पैसे दिले (नकली UPI, पैसे गेले नाहीत)'],
  ['Paid online (Razorpay test mode, no real money moved)', 'Paid online (Razorpay test mode, no real money moved)', 'ऑनलाइन भुगतान (Razorpay टेस्ट मोड, असली पैसा नहीं गया)', 'ऑनलाइन पैसे दिले (Razorpay टेस्ट मोड, खरे पैसे गेले नाहीत)'],
  ['Second payment received online; support will refund it', 'Second payment received online; support will refund it', 'दूसरा ऑनलाइन भुगतान मिला; सहायता टीम लौटाएगी', 'दुसरे ऑनलाइन पेमेंट मिळाले; सहाय्य टीम परत करेल'],
  ['Online payment received but the bill changed; support will check', 'Online payment received but the bill changed; support will check', 'ऑनलाइन भुगतान मिला पर बिल बदल गया; सहायता टीम जाँचेगी', 'ऑनलाइन पेमेंट मिळाले पण बिल बदलले; सहाय्य टीम तपासेल'],
  ['Reviewed', 'Reviewed', 'समीक्षा दी', 'अभिप्राय दिला'],
  ['Review edited', 'Review edited', 'समीक्षा बदली', 'अभिप्राय बदलला'],
  ['Dispute raised', 'Dispute raised', 'विवाद दर्ज', 'तक्रार नोंदवली'],
  ['Support read the chat for the dispute', 'Support read the chat for the dispute', 'विवाद के लिए सहायता टीम ने चैट पढ़ी', 'तक्रारीसाठी सहाय्य टीमने चॅट वाचली'],
  ['Dispute resolved by staff', 'Dispute resolved by SkillSetu staff', 'SkillSetu स्टाफ़ ने विवाद सुलझाया', 'SkillSetu कर्मचाऱ्यांनी तक्रार सोडवली'],
  ['Rework requested', 'Rework requested', 'दोबारा काम का अनुरोध', 'पुन्हा कामाची विनंती'],
  ['Rework accepted', 'Rework accepted', 'दोबारा काम स्वीकार', 'पुन्हा काम स्वीकारले'],
  ['Rework declined', 'Rework declined', 'दोबारा काम अस्वीकार', 'पुन्हा काम नाकारले'],
  ['Cancelled by customer', 'Cancelled by the customer', 'ग्राहक ने रद्द किया', 'ग्राहकाने रद्द केले'],
  ['Professional cancelled', 'The professional cancelled', 'पेशेवर ने रद्द किया', 'व्यावसायिकाने रद्द केले'],
  ['Professional no longer available', 'Professional no longer available', 'पेशेवर अब उपलब्ध नहीं', 'व्यावसायिक आता उपलब्ध नाहीत'],
  ['Cancelled by SkillSetu support', 'Cancelled by SkillSetu support', 'SkillSetu सहायता टीम ने रद्द किया', 'SkillSetu सहाय्य टीमने रद्द केले'],
  ['Professional did not arrive', 'The professional did not arrive', 'पेशेवर नहीं आए', 'व्यावसायिक आले नाहीत'],
  ['Free cancellation: professional late', 'Free cancellation: the professional was late', 'मुफ़्त रद्द: पेशेवर देर से', 'मोफत रद्द: व्यावसायिक उशिरा'],
  ['Visit charge applies', 'Visit charge applies', 'विज़िट शुल्क लागू', 'भेट शुल्क लागू'],
  ['Customer not available', 'Customer not available at the address', 'पते पर ग्राहक उपलब्ध नहीं', 'पत्त्यावर ग्राहक उपलब्ध नाहीत'],
  ['Cancelled: customer not available', 'Cancelled: customer not available', 'रद्द: ग्राहक उपलब्ध नहीं', 'रद्द: ग्राहक उपलब्ध नाहीत'],
  ['Seeded demo history', 'Demo history (synthetic)', 'डेमो इतिहास (नकली)', 'डेमो इतिहास (नकली)'],
];
const BY_NAME = new Map(EVENTS.map(([key, en, hi, mr]) => [key, [en, hi, mr] as const]));
export const knownEvents = () => EVENTS.map(([key]) => key);
export function eventText(event: string, t: T) {
  const words = BY_NAME.get(event);
  return words ? t(...words) : event;
}
