import {locales, type Locale} from '@skillsetu/i18n';
import trades from './trades.json';
import pages from './pages.json';
import {fillRules, helpArticles} from './help';

export {trades, pages, locales};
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
export function describe(locale: Locale, path: string) {
  const t = translator(locale);
  const trade = trades.find(item => 'services/' + item.slug === path);
  const page = pages.find(item => item.slug === path);
  const article = helpArticles.find(a => 'help/' + a.slug === path);
  if (article) return {title: localized(article.title, locale), summary: fillRules(localized(article.summary, locale))};
  if (trade) return {title: localized(trade.name, locale), summary: localized(trade.scope, locale)};
  if (page) return {title: localized(page.title, locale), summary: localized(page.intro, locale)};
  if (path === 'services') return {title: t('Service directory','सेवा निर्देशिका','सेवा निर्देशिका'), summary: t('Explore eight repair trades.','आठ मरम्मत सेवाओं को जानें।','आठ दुरुस्ती सेवा जाणून घ्या.')};
  return {title: t('Local skills. Lasting trust.','स्थानीय हुनर, गहरा भरोसा।','स्थानिक कौशल्य, दृढ विश्वास.'), summary: t('Find a guide for your repair. Learn how SkillSetu will check practical skills before connecting Pune households with professionals.','अपनी समस्या के लिए गाइड खोजें। जानें कि पुणे में पेशेवर से मिलाने से पहले स्किलसेतु व्यावहारिक कौशल की जाँच कैसे करेगा।','दुरुस्तीसाठी मार्गदर्शक शोधा. पुण्यात व्यावसायिकाशी ओळख करून देण्यापूर्वी स्किलसेतू प्रत्यक्ष कौशल्य कसे तपासेल ते जाणून घ्या.')};
}
export const site = new URL(process.env.SKILLSETU_PUBLIC_ORIGIN || 'http://localhost:3000');
export function href(locale: Locale, path = '') { return '/' + locale + (path ? '/' + path : ''); }
