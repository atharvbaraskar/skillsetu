import Link from 'next/link';
import {Icon} from '@skillsetu/ui/kit';
import {href, localized, nearby, trades, translator} from '../../../../../content/catalog';
import {iconFor} from '../../../../../content/trade-icons';
import {AreaPros} from '../../../../area-pros';
import {PriceCard} from '../../../../price-card';
import {AreaLd, areaMetadata, Chips, readArea} from '../../area';

type Params = {params: Promise<{locale: string; locality: string; trade: string}>};
export const dynamicParams = true;
export const revalidate = 86400;
export function generateStaticParams() {return [];}
export async function generateMetadata({params}: Params) {
  const {locale, path, title, summary} = await readArea(params);
  return areaMetadata(locale, path, title, summary);
}

export default async function AreaTrade({params}: Params) {
  const {locale, place, trade, path, title, summary} = await readArea(params);
  const t = translator(locale);
  const tr = trade!;
  const name = localized(place.name, locale);
  const tradeName = localized(tr.name, locale);
  return <div className="article-page area-page">
    <AreaLd locale={locale} path={path} title={title} placeName={place.name[0]!} tradeName={tr.name[0]}/>
    <Link className="back-link" href={href(locale, 'pune/' + place.slug)}><Icon name="ArrowLeft" size={15}/> {t(`All services in ${name}`, `${name} की सभी सेवाएँ`, `${name} मधील सर्व सेवा`)}</Link>
    <div className="dashboard-heading"><div><span className="section-kicker">{t('PUNE PILOT', 'पुणे पायलट', 'पुणे पायलट')}</span><h1>{title}</h1><p className="lead">{summary}</p></div>
      <span className="trade-icon trade-0 area-icon"><Icon name={iconFor(tr.slug)} size={28}/></span></div>
    <div className="article-body">
      <AreaPros locality={place.slug} localityName={name} trade={tr.slug} tradeName={tradeName}/>
      <h2>{t('What this covers', 'इसमें क्या शामिल है', 'यात काय येते')}</h2>
      <p>{localized(tr.scope, locale)}</p>
      <h2>{t('What to note', 'क्या ध्यान दें', 'काय नोंदवावे')}</h2>
      <p>{localized(tr.question, locale)}</p>
      <PriceCard trade={tr.slug}/>
      <h2>{t(`${tradeName} in nearby areas`, `पास के इलाकों में ${tradeName}`, `जवळच्या परिसरात ${tradeName}`)}</h2>
      <Chips items={nearby(place.slug).map(l => ({href: href(locale, 'pune/' + l.slug + '/' + tr.slug), label: localized(l.name, locale)}))}/>
      <h2>{t(`Other services in ${name}`, `${name} में अन्य सेवाएँ`, `${name} मधील इतर सेवा`)}</h2>
      <Chips items={trades.filter(x => x.slug !== tr.slug).map(x => ({href: href(locale, 'pune/' + place.slug + '/' + x.slug), label: localized(x.name, locale)}))}/>
    </div>
  </div>;
}
