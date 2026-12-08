'use client';
import {useState, useEffect, type FormEvent} from 'react';
import Link from 'next/link';
import {href, localized, trades, translator, type Locale} from '../content/catalog';

export function GuideSearch({locale}: {locale:Locale}) {
  const t = translator(locale);
  const [query,setQuery] = useState('');
  const [submitted,setSubmitted] = useState<string|null>(null);
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* Online browsing works without offline storage. */ });
    }
  }, []);
  function search(event: FormEvent) {
    event.preventDefault();
    setSubmitted(query.trim().toLocaleLowerCase(locale));
  }
  const matches = submitted ? trades.filter(trade => [...trade.terms, ...trade.name].some(term => submitted.includes(term.toLowerCase().trim()))) : [];
  return <div className="searchbox"><form onSubmit={search}>
    <label htmlFor="problem">{t('What needs fixing?','क्या ठीक कराना है?','काय दुरुस्त करायचे आहे?')}</label>
    <div className="searchrow"><input id="problem" value={query} onChange={event => {setQuery(event.target.value); setSubmitted(null);}} maxLength={240} required pattern=".*\S.*" placeholder={t('e.g. My kitchen tap is leaking','जैसे, रसोई का नल टपक रहा है','उदा. स्वयंपाकघरातील नळ गळतोय')}/>
    <button>{t('Find a guide','गाइड खोजें','मार्गदर्शक शोधा')} <span aria-hidden="true">↗</span></button></div>
    </form><div role="status">{submitted !== null && <div className="results"><p>{matches.length ? t('Related guides','संबंधित गाइड','संबंधित मार्गदर्शक') : t('No matching guide. Browse all eight trades.','गाइड नहीं मिली। सभी आठ सेवाएँ देखें।','मार्गदर्शक सापडला नाही. सर्व आठ सेवा पहा.')}</p>{matches.map(trade=><Link key={trade.slug} href={href(locale,'services/'+trade.slug)}>{localized(trade.name,locale)} → </Link>)}{!matches.length && <Link href={href(locale,'services')}>{t('Service directory','सेवा निर्देशिका','सेवा निर्देशिका')} →</Link>}</div>}</div></div>;
}
