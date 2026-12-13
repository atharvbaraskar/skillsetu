import Link from 'next/link';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {Icon} from '@skillsetu/ui/kit';
import {describe, href, isLocale, locales, localized, site, translator, type Locale} from '../../../../content/catalog';
import {helpArticles} from '../../../../content/help';
import {GetHelpButton, RuleText} from '../../../help-centre';

type Params = {params: Promise<{locale: string; article: string}>};
export const dynamicParams = false;
export function generateStaticParams() {return helpArticles.map(a => ({article: a.slug}));}
async function read({params}: Params) {
  const {locale, article} = await params;
  const found = helpArticles.find(a => a.slug === article);
  if (!isLocale(locale) || !found) notFound();
  return {locale: locale as Locale, article: found};
}
export async function generateMetadata(props: Params): Promise<Metadata> {
  const {locale, article} = await read(props);
  const path = 'help/' + article.slug;
  const {title, summary} = describe(locale, path);
  return {title: title + ' | SkillSetu', description: summary, alternates: {canonical: href(locale, path), languages: Object.fromEntries(locales.map(l => [l, href(l, path)]))}};
}

export default async function HelpArticlePage(props: Params) {
  const {locale, article} = await read(props);
  const t = translator(locale);
  const title = localized(article.title, locale);
  const related = helpArticles.filter(a => a.topic === article.topic && a.slug !== article.slug);
  const ld = {'@context': 'https://schema.org', '@type': 'Article', headline: title, inLanguage: locale, url: new URL(href(locale, 'help/' + article.slug), site).href};
  return <div className="article-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(ld).replace(/</g, '\\u003c')}}/>
    <Link className="back-link" href={href(locale, 'help')}><Icon name="ArrowLeft" size={15}/> {t('Help centre', 'सहायता केंद्र', 'मदत केंद्र')}</Link>
    <div className="dashboard-heading"><div><span className="section-kicker">{t('HELP ARTICLE', 'सहायता लेख', 'मदत लेख')}</span><h1>{title}</h1>
      <p className="lead"><RuleText text={localized(article.summary, locale)}/></p></div></div>
    <div className="article-body">
      {article.body.map((words, i) => <p key={i}><RuleText text={localized(words, locale)}/></p>)}
      <div className="help-still">
        <strong>{t('Still need help?', 'अब भी मदद चाहिए?', 'अजून मदत हवी?')}</strong>
        <p>{t('Open a help request. A person from the SkillSetu support team will answer.', 'सहायता अनुरोध खोलें। SkillSetu सहायता टीम का एक व्यक्ति जवाब देगा।', 'मदत विनंती उघडा. SkillSetu सहाय्य टीममधील एक व्यक्ती उत्तर देईल.')}</p>
        <GetHelpButton className="btn btn-primary"/>
      </div>
      {!!related.length && <div className="related-links">{related.map(a => <Link key={a.slug} className="chip" href={href(locale, 'help/' + a.slug)}>{localized(a.title, locale)}</Link>)}</div>}
    </div>
  </div>;
}
