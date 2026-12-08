import type {ReactNode} from 'react';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {isLocale, locales, site} from '../../content/catalog';
import '../public.css';

export const metadata: Metadata = {metadataBase: site, applicationName: 'SkillSetu', icons: {icon: '/brand/icon-192.png'}};
export function generateStaticParams() {return locales.map(locale => ({locale}));}
export const dynamicParams = false;
export default async function Layout({children, params}: {children: ReactNode; params: Promise<{locale:string}>}) {
  const {locale} = await params;
  if (!isLocale(locale)) notFound();
  return <html lang={locale}><body>{children}</body></html>;
}
