import Link from 'next/link';
import {Icon} from '@skillsetu/ui/kit';
import {href, localized, nearby, trades, translator} from '../../../../content/catalog';
import {iconFor} from '../../../../content/trade-icons';
import {AreaPros} from '../../../area-pros';
import {AreaLd, areaMetadata, Chips, readArea} from '../area';

type Params = {params: Promise<{locale: string; locality: string}>};
export const dynamicParams = true;
export const revalidate = 86400;
export function generateStaticParams() {return [];}
export async function generateMetadata({params}: Params) {
  const {locale, path, title, summary} = await readArea(params);
  return areaMetadata(locale, path, title, summary);
}

export default async function AreaHub({params}: Params) {
  const {locale, place, path, title, summary} = await readArea(params);
  const t = translator(locale);
  const name = localized(place.name, locale);
  return <div className="subpage area-page">
    <AreaLd locale={locale} path={path} title={title} placeName={place.name[0]!}/>
    <Link className="back-link" href={href(locale, 'coverage')}><Icon name="ArrowLeft" size={15}/> {t('Coverage areas', 'सेवा क्षेत्र', 'सेवा क्षेत्र')}</Link>
    <div className="subpage-hero"><span className="section-kicker">{t('PUNE PILOT', 'पुणे पायलट', 'पुणे पायलट')}</span><h1>{title}</h1><p>{summary}</p></div>
    <AreaPros locality={place.slug} localityName={name}/>
    <h2 className="area-heading">{t(`Services in ${name}`, `${name} में सेवाएँ`, `${name} मधील सेवा`)}</h2>
    <div className="trade-grid">{trades.map((tr, i) => <Link className="trade-card" key={tr.slug} href={href(locale, path + '/' + tr.slug)}>
      <span className={`trade-icon trade-${i % 6}`}><Icon name={iconFor(tr.slug)} size={23}/></span>
      <span><strong>{localized(tr.name, locale)}</strong><small>{localized(tr.scope, locale)}</small></span>
      <Icon name="ArrowRight" size={17} className="trade-arrow"/></Link>)}</div>
    <h2 className="area-heading">{t('Nearby areas', 'पास के इलाके', 'जवळचे परिसर')}</h2>
    <Chips items={nearby(place.slug).map(l => ({href: href(locale, 'pune/' + l.slug), label: localized(l.name, locale)}))}/>
  </div>;
}
