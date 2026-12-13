import Link from 'next/link';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {describe, href, isLocale, localities, locales, site, trades, type Locale} from '../../../content/catalog';

// Shared by the area hub and the area-and-trade pages (Phase Q8). Rendered on first request and
// cached for a day, so the build does not grow by hundreds of pages.
export async function readArea(params: Promise<{locale: string; locality: string; trade?: string}>) {
  const {locale, locality, trade} = await params;
  const place = localities.find(l => l.slug === locality);
  const tr = trade === undefined ? undefined : trades.find(x => x.slug === trade);
  if (!isLocale(locale) || !place || (trade !== undefined && !tr)) notFound();
  const path = 'pune/' + place.slug + (tr ? '/' + tr.slug : '');
  return {locale: locale as Locale, place, trade: tr, path, ...describe(locale as Locale, path)};
}
export function areaMetadata(locale: Locale, path: string, title: string, summary: string): Metadata {
  const url = href(locale, path);
  return {title: title + ' | SkillSetu', description: summary, alternates: {canonical: url, languages: Object.fromEntries(locales.map(l => [l, href(l, path)]))}, openGraph: {title, description: summary, url, type: 'website', siteName: 'SkillSetu', locale: locale + '_IN'}};
}
export function AreaLd({locale, path, title, placeName, tradeName}: {locale: Locale; path: string; title: string; placeName: string; tradeName?: string}) {
  const ld = {'@context': 'https://schema.org', '@type': tradeName ? 'Service' : 'WebPage', name: title, inLanguage: locale, url: new URL(href(locale, path), site).href,
    ...(tradeName ? {serviceType: tradeName, areaServed: {'@type': 'Place', name: placeName + ', Pune'}, provider: {'@type': 'Organization', name: 'SkillSetu'}} : {})};
  return <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(ld).replace(/</g, '\\u003c')}}/>;
}
export function Chips({items}: {items: {href: string; label: string}[]}) {
  return <div className="related-links">{items.map(i => <Link key={i.href} className="chip" href={i.href}>{i.label}</Link>)}</div>;
}
