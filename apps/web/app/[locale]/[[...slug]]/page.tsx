import Image from 'next/image';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {describe, href, isLocale, locales, localized, pages, paths, site, trades, translator, type Locale} from '../../../content/catalog';
import {GuideSearch} from '../../guide-search';

type Params = {params: Promise<{locale:string; slug?:string[]}>};
export const dynamicParams = false;
export function generateStaticParams() {return paths.map(path => ({slug: path ? path.split('/') : []}));}
async function readRoute({params}: Params) {
  const {locale,slug} = await params;
  const path = (slug ?? []).join('/');
  if (!isLocale(locale) || !paths.includes(path)) notFound();
  return {locale,path,...describe(locale,path)};
}
export async function generateMetadata(props:Params):Promise<Metadata> {
  const {locale,path,title,summary} = await readRoute(props);
  const url=href(locale,path);
  return {title:title+' | SkillSetu',description:summary,alternates:{canonical:url,languages:Object.fromEntries(locales.map(l=>[l,href(l,path)]))},openGraph:{title,description:summary,url,type:'website',siteName:'SkillSetu',locale:locale+'_IN',images:['/brand/electrician-goa.webp']}};
}
function Directory({locale}:{locale:Locale}) {
  return <div className="directory">{trades.map(trade=><Link className="trade" key={trade.slug} href={href(locale,'services/'+trade.slug)}>
    <div><h3>{localized(trade.name,locale)}</h3><p>{localized(trade.scope,locale)}</p></div><span className="arrow" aria-hidden="true">↗</span></Link>)}</div>;
}
export default async function PublicPage(props:Params) {
  const {locale,path,title,summary} = await readRoute(props);
  const t=translator(locale);
  const page=pages.find(p=>p.slug===path);
  const trade=trades.find(p=>'services/'+p.slug===path);
  const home=href(locale);
  const nav=(key:string)=> <Link key={key} href={href(locale,key)}>{describe(locale,key).title}</Link>;
  const dir=t('Explore the trades','सेवाएँ जानें','सेवा जाणून घ्या');
  const isPolicy=['terms','privacy','refunds','cookies','community'].includes(path);
  const structured = {'@context':'https://schema.org','@type':path.startsWith('services/')?'WebPage':path==='services'?'CollectionPage':'WebPage',name:title,inLanguage:locale,url:new URL(href(locale,path),site).href};
  return <><script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(structured).replace(/</g,'\\u003c')}}/>
  <a className="skip" href="#main">{t('Skip to content','सामग्री पर जाएँ','मजकुरावर जा')}</a>
  <header><div className="bar"><Link className="brand" href={home}><Image src="/brand/skillsetu-logo.png" width={50} height={50} alt=""/><b>SkillSetu</b></Link>
  <nav aria-label={t('Main menu','मुख्य मेनू','मुख्य मेनू')}>{nav('services')}{nav('trust')}{nav('professionals')}<Link href={href(locale,'account')}>{t('Account','खाता','खाते')}</Link></nav>
  <div className="languages" aria-label={t('Language','भाषा','भाषा')}>{locales.map(l=><Link key={l} lang={l} hrefLang={l} aria-current={locale===l?'true':undefined} href={href(l,path)}>{l==='en'?'English':l==='hi'?'हिन्दी':'मराठी'}</Link>)}</div></div></header>
  <main id="main" className="wrap">{!path ? <>
  <div className="hero"><div className="intro"><Link className="place" href={href(locale,'coverage')}>● {t('Pune pilot','पुणे पायलट','पुणे पायलट')}</Link><h1>{title}</h1><p>{summary}</p><GuideSearch locale={locale}/></div>
  <figure><Image src="/brand/electrician-goa.webp" alt={t('An electrician at work in Goa','गोवा में काम करता इलेक्ट्रिशियन','गोव्यात काम करणारा इलेक्ट्रिशियन')} width={1280} height={720} priority sizes="(max-width: 760px) 100vw, 45vw"/><figcaption><a href="https://commons.wikimedia.org/wiki/File:Electrician_at_work,_Goa,_India.jpg">Frederick Noronha</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></figcaption></figure></div>
  <section><h2>{dir}</h2><Directory locale={locale}/></section>
  <section className="featureGrid">{['how-it-works','trust','professionals'].map(key=><article key={key}><h2>{nav(key)}</h2><p>{describe(locale,key).summary}</p></article>)}</section>
  <section className="article"><h2>{t('Before you book','बुकिंग से पहले','बुकिंगपूर्वी')}</h2><details><summary>{t('Are visits available now?','क्या अभी बुकिंग खुली है?','सध्या बुकिंग सुरू आहे का?')}</summary><p>{describe(locale,'coverage').summary}</p>{nav('help')}</details></section></> :
  <><Link className="back" href={home}>← SkillSetu</Link><div className="pageTitle"><h1>{title}</h1><p>{summary}</p></div>
  {path==='services' ? <Directory locale={locale}/> : <section className="article">
  {isPolicy && <p className="notice">{t('Preview policy · legal review pending','पूर्वावलोकन नीति · कानूनी समीक्षा बाकी','पूर्वावलोकन धोरण · कायदेशीर परीक्षण बाकी')}</p>}
  {page && <p>{localized(page.detail,locale)}</p>}
  {trade && <><h2>{t('What to note','क्या ध्यान दें','काय नोंदवावे')}</h2><p>{localized(trade.question,locale)}</p><h2>{t('Price guide','कीमत की जानकारी','किंमत मार्गदर्शक')}</h2><p>{t('An estimate depends on the fault, parts and work needed. Pilot rates have not been published. The final itemised bill will use the work recorded and the applicable pricing rules.','अनुमान खराबी, पुर्ज़ों और काम पर निर्भर है। पायलट दरें अभी प्रकाशित नहीं हैं। अंतिम मदवार बिल दर्ज काम और लागू नियमों से बनेगा।','अंदाज बिघाड, सुटे भाग आणि कामावर ठरतो. पायलटचे दर अद्याप जाहीर झालेले नाहीत. अंतिम तपशीलवार बिल नोंदवलेले काम व लागू नियमांवर ठरेल.')}</p>
  <details><summary>{t('Can I request this service?','क्या इस सेवा की बुकिंग खुली है?','ही सेवा बुक करता येते का?')}</summary><p>{describe(locale,'help').summary}</p></details></>}
  <div className="related">{(path==='help'?['contact','trust','refunds']:path==='contact'?['help','guides']:['services','help']).map(nav)}</div></section>}</>}</main>
  <footer><div className="wrap"><strong>SkillSetu</strong><div className="footlinks">{['how-it-works','coverage','about','guides','help','contact','privacy','terms','refunds','community','cookies'].map(nav)}</div></div></footer></>;
}
