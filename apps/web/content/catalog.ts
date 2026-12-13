import {locales, type Locale} from '@skillsetu/i18n';
import trades from './trades.json';
import pages from './pages.json';
import {fillRules, helpArticles} from './help';
import localities from './localities.json';

export {trades, pages, locales, localities};
export type {Locale};
export function isLocale(value: string): value is Locale {
  return locales.some(locale => locale === value);
}
export function translator(locale: Locale) {
  return (en: string, hi: string, mr: string) => locale === 'hi' ? hi : locale === 'mr' ? mr : en;
}
export function localized(words: string[], locale: Locale) {
  return words.at(locales.indexOf(locale)) ?? words[0];
}
// The help centre has its own routes (app/[locale]/help); the catch-all serves the rest.
export const paths = ['', 'services', ...trades.map(item => 'services/' + item.slug), ...pages.filter(item => item.slug !== 'help').map(item => item.slug)];
export const helpPaths = ['help', ...helpArticles.map(a => 'help/' + a.slug)];
// Area pages (Phase Q8): one hub per Pune locality and one page per locality and trade.
export const areaPaths = localities.flatMap(l => ['pune/' + l.slug, ...trades.map(tr => 'pune/' + l.slug + '/' + tr.slug)]);
/** The nearest other localities, for links between area pages. */
export function nearby(slug: string, count = 5) {
  const here = localities.find(l => l.slug === slug);
  if (!here) return [];
  const d = (l: {lat: number; lng: number}) => (l.lat - here.lat) ** 2 + ((l.lng - here.lng) * Math.cos(here.lat * Math.PI / 180)) ** 2;
  return localities.filter(l => l.slug !== slug).sort((x, y) => d(x) - d(y)).slice(0, count);
}
export function describe(locale: Locale, path: string) {
  const t = translator(locale);
  const trade = trades.find(item => 'services/' + item.slug === path);
  const page = pages.find(item => item.slug === path);
  const article = helpArticles.find(a => 'help/' + a.slug === path);
  if (article) return {title: localized(article.title, locale), summary: fillRules(localized(article.summary, locale))};
  const [root, areaSlug, areaTradeSlug, ...extra] = path.split('/');
  const area = root === 'pune' && !extra.length ? [path, areaSlug, areaTradeSlug] : null;
  const place = area ? localities.find(l => l.slug === areaSlug) : undefined;
  const areaTrade = area && areaTradeSlug ? trades.find(tr => tr.slug === areaTradeSlug) : undefined;
  if (place && areaTrade) return {
    title: t(`${localized(areaTrade.name, locale)} in ${localized(place.name, locale)}, Pune`, `${localized(place.name, locale)}, पुणे में ${localized(areaTrade.name, locale)}`, `${localized(place.name, locale)}, पुणे येथे ${localized(areaTrade.name, locale)}`),
    summary: t(`Verified professionals for ${localized(areaTrade.name, locale).toLowerCase()} who serve ${localized(place.name, locale)}: indicative prices, what to note and free times.`, `${localized(place.name, locale)} में ${localized(areaTrade.name, locale)} के सत्यापित पेशेवर: अनुमानित कीमतें, ध्यान देने वाली बातें और खाली समय।`, `${localized(place.name, locale)} मध्ये ${localized(areaTrade.name, locale)} साठी सत्यापित व्यावसायिक: अंदाजे किंमती, नोंदवण्याच्या गोष्टी आणि मोकळ्या वेळा.`),
  };
  if (place && !area?.[2]) return {
    title: t(`Repair help in ${localized(place.name, locale)}, Pune`, `${localized(place.name, locale)}, पुणे में मरम्मत सहायता`, `${localized(place.name, locale)}, पुणे येथे दुरुस्ती मदत`),
    summary: t(`Find reviewer-verified professionals who serve ${localized(place.name, locale)} for eight repair trades.`, `${localized(place.name, locale)} में आठ मरम्मत सेवाओं के लिए समीक्षक-सत्यापित पेशेवर खोजें।`, `${localized(place.name, locale)} मध्ये आठ दुरुस्ती सेवांसाठी परीक्षक-सत्यापित व्यावसायिक शोधा.`),
  };
  if (trade) return {title: localized(trade.name, locale), summary: localized(trade.scope, locale)};
  if (page) return {title: localized(page.title, locale), summary: localized(page.intro, locale)};
  if (path === 'services') return {title: t('Service directory','सेवा निर्देशिका','सेवा निर्देशिका'), summary: t('Explore eight repair trades.','आठ मरम्मत सेवाओं को जानें।','आठ दुरुस्ती सेवा जाणून घ्या.')};
  return {title: t('Local skills. Lasting trust.','स्थानीय हुनर, गहरा भरोसा।','स्थानिक कौशल्य, दृढ विश्वास.'), summary: t('Find a guide for your repair. Learn how SkillSetu will check practical skills before connecting Pune households with professionals.','अपनी समस्या के लिए गाइड खोजें। जानें कि पुणे में पेशेवर से मिलाने से पहले स्किलसेतु व्यावहारिक कौशल की जाँच कैसे करेगा।','दुरुस्तीसाठी मार्गदर्शक शोधा. पुण्यात व्यावसायिकाशी ओळख करून देण्यापूर्वी स्किलसेतू प्रत्यक्ष कौशल्य कसे तपासेल ते जाणून घ्या.')};
}
export const site = new URL(process.env.SKILLSETU_PUBLIC_ORIGIN || 'http://localhost:3000');
export function href(locale: Locale, path = '') { return '/' + locale + (path ? '/' + path : ''); }
