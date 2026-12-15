import Link from 'next/link';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {Icon} from '@skillsetu/ui/kit';
import {describe, href, isLocale, locales, localized, translator} from '../../../content/catalog';
import {fillRules, helpArticles, helpTopics} from '../../../content/help';
import {HelpActions, HelpSearch} from '../../help-centre';
import {SupportContact} from '../../support-contact';
import {HelpAssistant} from '../../help-assistant';

type Params = {params: Promise<{locale: string}>};
export async function generateMetadata({params}: Params): Promise<Metadata> {
  const {locale} = await params;
  if (!isLocale(locale)) notFound();
  const {title, summary} = describe(locale, 'help');
  return {title: title + ' | SkillSetu', description: summary, alternates: {canonical: href(locale, 'help'), languages: Object.fromEntries(locales.map(l => [l, href(l, 'help')]))}};
}

export default async function HelpCentre({params}: Params) {
  const {locale} = await params;
  if (!isLocale(locale)) notFound();
  const t = translator(locale);
  const {title, summary} = describe(locale, 'help');
  return <div className="subpage help-centre">
    <div className="subpage-hero">
      <span className="section-kicker">{t('HELP CENTRE', 'सहायता केंद्र', 'मदत केंद्र')}</span>
      <h1>{title}</h1>
      <p>{summary}</p>
    </div>
    <HelpSearch locale={locale}/>
    <HelpAssistant/>
    <HelpActions/>
    {helpTopics.map(topic => <section className="help-topic" key={topic.key} aria-labelledby={'topic-' + topic.key}>
      <h2 id={'topic-' + topic.key}>{localized(topic.title, locale)}</h2>
      <ul className="help-articles">{helpArticles.filter(a => a.topic === topic.key).map(a => <li key={a.slug}>
        <Link href={href(locale, 'help/' + a.slug)}><Icon name="BookOpen" size={18}/><span><strong>{localized(a.title, locale)}</strong><small>{fillRules(localized(a.summary, locale))}</small></span><Icon name="ArrowRight" size={16} className="trade-arrow"/></Link>
      </li>)}</ul>
    </section>)}
    <SupportContact locale={locale}/>
  </div>;
}
