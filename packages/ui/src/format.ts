/**
 * One format per job across SkillSetu (blueprint §10). Times are always IST; digits stay Latin
 * in every language so prices, times and codes look the same on every screen.
 */
export type Lang = 'en' | 'hi' | 'mr';

const IST = 'Asia/Kolkata';
const tag = (lang: Lang) => `${lang === 'en' ? 'en' : lang}-IN-u-nu-latn`;
const pick = (lang: Lang, en: string, hi: string, mr: string) => (lang === 'hi' ? hi : lang === 'mr' ? mr : en);
const dayKey = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: IST });

/** "4:30 PM" */
export function time(iso: string | Date, lang: Lang = 'en') {
  return new Date(iso)
    .toLocaleTimeString(tag(lang), { timeZone: IST, hour: 'numeric', minute: '2-digit' })
    .replace(/\b(am|pm)\b/, (m) => m.toUpperCase());
}

/** "12 Dec 2026" */
export function day(iso: string | Date, lang: Lang = 'en') {
  return new Date(iso).toLocaleDateString(tag(lang), { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' });
}

/** "Today, 4:30 PM", "Tomorrow, 9:00 AM", otherwise "Thu 12 Dec, 4:30 PM" (year added when it differs). */
export function when(iso: string | Date, lang: Lang = 'en', now: Date = new Date()) {
  const date = new Date(iso);
  const key = dayKey(date);
  const clock = time(date, lang);
  if (key === dayKey(now)) return `${pick(lang, 'Today', 'आज', 'आज')}, ${clock}`;
  if (key === dayKey(new Date(now.getTime() + 86400000))) return `${pick(lang, 'Tomorrow', 'कल', 'उद्या')}, ${clock}`;
  const sameYear = date.toLocaleDateString('en-CA', { timeZone: IST, year: 'numeric' }) === now.toLocaleDateString('en-CA', { timeZone: IST, year: 'numeric' });
  const label = date.toLocaleDateString(tag(lang), { timeZone: IST, weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  return `${label}, ${clock}`;
}

/** "₹1,249", or "₹1,249.50" only when there are paise. */
export function rupees(paise: number) {
  return '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
}

/** "+91 98765 43210"; masked: "+91 98••• ••210". Other formats are returned unchanged. */
export function phone(e164: string, masked = false) {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164.replace(/\s/g, ''));
  if (!m) return e164;
  const [, a, b] = m;
  return masked ? `+91 ${a.slice(0, 2)}••• ••${b.slice(2)}` : `+91 ${a} ${b}`;
}

/** Status words in the reader's language (blueprint §10 glossary). Unknown values are shown as they are. */
const STATUS = new Map<string, [string, string, string]>(Object.entries({
  Requested: ['Requested', 'अनुरोध भेजा', 'विनंती पाठवली'],
  Accepted: ['Accepted', 'स्वीकार हुआ', 'स्वीकारले'],
  Declined: ['Declined', 'अस्वीकार', 'नाकारले'],
  Unassigned: ['Nobody accepted yet', 'अभी किसी ने स्वीकार नहीं किया', 'अद्याप कोणी स्वीकारले नाही'],
  InProgress: ['In progress', 'काम जारी', 'काम सुरू'],
  Completed: ['Completed', 'काम पूरा', 'काम पूर्ण'],
  PaymentDue: ['Payment due', 'भुगतान बाकी', 'पेमेंट बाकी'],
  Closed: ['Closed', 'बंद', 'बंद'],
  Cancelled: ['Cancelled', 'रद्द', 'रद्द'],
  Disputed: ['In dispute', 'विवाद में', 'वादात'],
  Draft: ['Draft', 'ड्राफ़्ट', 'मसुदा'],
  Submitted: ['Submitted', 'जमा किया', 'सादर केले'],
  UnderReview: ['Under review', 'समीक्षा में', 'तपासणीत'],
  AdditionalInformationRequired: ['Information needed', 'जानकारी चाहिए', 'माहिती हवी'],
  Approved: ['Approved', 'स्वीकृत', 'मंजूर'],
  Rejected: ['Rejected', 'अस्वीकृत', 'नामंजूर'],
  Pending: ['Awaiting approval', 'मंज़ूरी बाकी', 'मंजुरी बाकी'],
  Included: ['Included', 'शामिल', 'समाविष्ट'],
  Claimed: ['Awaiting review', 'समीक्षा बाकी', 'तपासणी बाकी'],
  Open: ['Open', 'खुला', 'उघडे'],
  Acknowledged: ['Seen by support', 'सहायता ने देखा', 'सहाय्य टीमने पाहिले'],
  WaitingForCustomer: ['Waiting for your reply', 'आपके जवाब की प्रतीक्षा', 'तुमच्या उत्तराची प्रतीक्षा'],
} satisfies Record<string, [string, string, string]>));
export function statusText(status: string, lang: Lang = 'en') {
  const words = STATUS.get(status);
  return words ? pick(lang, ...words) : status;
}
