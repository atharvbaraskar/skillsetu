import type {ReactNode} from 'react';
import type {Metadata, Viewport} from 'next';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {ConfirmProvider, ToastProvider, Icon} from '@skillsetu/ui/kit';
import '@skillsetu/ui/skillsetu.css';
import '../public.css';
import {describe, href, isLocale, locales, site, translator, type Locale} from '../../content/catalog';
import {SessionProvider} from '../session';
import {SiteHeader} from '../site-header';

export const metadata: Metadata = {metadataBase: site, applicationName: 'SkillSetu', icons: {icon: '/brand/icon-192.png'}};
export const viewport: Viewport = {themeColor: '#0f766e'};
export function generateStaticParams() {return locales.map(locale => ({locale}));}
export const dynamicParams = false;
const apiOrigin = process.env.SKILLSETU_API_ORIGIN ?? 'http://127.0.0.1:4100';
// Local development: the API accepts only the 127.0.0.1 origin and its session cookie is
// SameSite=Strict, so a page opened on "localhost" cannot talk to it. Move such visits
// to 127.0.0.1 before anything loads. Never active when the API runs on a real host.
const loopbackRedirect = new URL(apiOrigin).hostname === '127.0.0.1'
  ? "if(location.hostname==='localhost')location.replace(location.href.replace('//localhost','//127.0.0.1'))"
  : null;

function SiteFooter({locale}: {locale: Locale}) {
  const t = translator(locale);
  const link = (path: string) => <Link key={path} href={href(locale, path)}>{describe(locale, path).title}</Link>;
  return <footer className="footer">
    <div className="footer-main">
      <div className="footer-brand">
        {/* Decorative: the wordmark beside it names the brand. */}
        <img src="/brand/skillsetu-mark-160.png" alt="" className="footer-brand-logo" width={71} height={38}/>
        <div><strong>skillsetu</strong><p>{t('Bringing trust to every doorstep.','हर दरवाज़े तक भरोसा।','प्रत्येक दारापर्यंत विश्वास.')}</p></div>
      </div>
      <div className="footer-links">
        <Link href={href(locale,'find')}>{t('Find a professional','पेशेवर खोजें','व्यावसायिक शोधा')}</Link>
        {['how-it-works','services','trust','professionals','coverage','help','contact','privacy','terms','partner-terms','refunds','community','cookies'].map(link)}
      </div>
      <div className="footer-note"><Icon name="ShieldCheck" size={17}/> {t('Built around trust, skill and transparency.','भरोसे, हुनर और पारदर्शिता पर आधारित।','विश्वास, कौशल्य आणि पारदर्शकतेवर आधारित.')}</div>
    </div>
    <div className="footer-bottom">
      <span>© 2026 SkillSetu · {t('Final-year engineering project, PES Modern College of Engineering, Pune','अंतिम वर्ष इंजीनियरिंग परियोजना, पीईएस मॉडर्न कॉलेज ऑफ इंजीनियरिंग, पुणे','अंतिम वर्ष अभियांत्रिकी प्रकल्प, पीईएस मॉडर्न कॉलेज ऑफ इंजिनिअरिंग, पुणे')}</span>
      <span>{t('Made for local communities','स्थानीय समुदायों के लिए','स्थानिक समुदायांसाठी')} <img src="/brand/skillsetu-mark-160.png" alt="" className="footer-small-logo" width={30} height={16}/></span>
    </div>
  </footer>;
}

export default async function Layout({children, params}: {children: ReactNode; params: Promise<{locale:string}>}) {
  const {locale} = await params;
  if (!isLocale(locale)) notFound();
  const t = translator(locale);
  return <html lang={locale}><body>
    {loopbackRedirect && <script dangerouslySetInnerHTML={{__html: loopbackRedirect}}/>}
    <a className="skip-link" href="#main">{t('Skip to content','सामग्री पर जाएँ','मजकुरावर जा')}</a>
    <SessionProvider apiOrigin={apiOrigin} locale={locale}><ToastProvider><ConfirmProvider>
      <div className="app-shell">
        <SiteHeader/>
        <main id="main">{children}</main>
        <SiteFooter locale={locale}/>
      </div>
    </ConfirmProvider></ToastProvider></SessionProvider>
  </body></html>;
}
