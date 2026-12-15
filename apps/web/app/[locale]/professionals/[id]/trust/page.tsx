import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {isLocale} from '../../../../../content/catalog';
import {PublicTrustPage} from '../../../../trust-view';

const titles = {en: 'Trust score of a verified professional', hi: 'सत्यापित पेशेवर का भरोसा अंक', mr: 'सत्यापित व्यावसायिकाचे विश्वास गुण'} as const;
type Params = {params: Promise<{locale: string; id: string}>};
export async function generateMetadata({params}: Params): Promise<Metadata> {
  const {locale, id} = await params;
  if (!isLocale(locale)) return {};
  const title = locale === 'hi' ? titles.hi : locale === 'mr' ? titles.mr : titles.en;
  return {
    title: `${title} | SkillSetu`,
    description: 'How SkillSetu’s trust-v1 score is made from verified facts. Not a government certificate.',
    alternates: {canonical: `/${locale}/professionals/${id}/trust`, languages: {en: `/en/professionals/${id}/trust`, hi: `/hi/professionals/${id}/trust`, mr: `/mr/professionals/${id}/trust`}},
  };
}
// Rendered on request: scores change as work is recorded.
export const dynamicParams = true;
export default async function Page({params}: Params) {
  const {locale, id} = await params;
  if (!isLocale(locale) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  return <PublicTrustPage id={id}/>;
}
