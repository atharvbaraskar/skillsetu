import {notFound} from 'next/navigation';
import {isLocale, localized, trades} from '../../../../content/catalog';
import {WorkerProfile} from '../../../worker-profile';

export const metadata = {title: 'Verified professional | SkillSetu'};
// Profiles are rendered on request: professionals are approved at any time.
export const dynamicParams = true;
export default async function Page({params}: {params: Promise<{locale: string; id: string}>}) {
  const {locale, id} = await params;
  if (!isLocale(locale) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tradeNames = Object.fromEntries(trades.map(tr => [tr.slug, localized(tr.name, locale)]));
  return <WorkerProfile id={id} tradeNames={tradeNames}/>;
}
