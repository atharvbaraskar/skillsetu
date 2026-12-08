import {notFound} from 'next/navigation';
import Link from 'next/link';
import {Icon} from '@skillsetu/ui/kit';
import {isLocale,translator} from '../../../../content/catalog';
import {Application} from '../../../professional-application';
export const metadata={title:'Professional application | SkillSetu',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;if(!isLocale(locale))notFound();
  const t=translator(locale);
  return <div className="dashboard-page">
    <Link className="back-link" href={'/'+locale+'/pro'}><Icon name="ArrowLeft" size={15}/> {t('Professional workspace','पेशेवर कार्यक्षेत्र','व्यावसायिक कार्यक्षेत्र')}</Link>
    <div className="dashboard-heading"><div><span className="section-kicker">{t('JOIN AS A PROFESSIONAL','पेशेवर के रूप में जुड़ें','व्यावसायिक म्हणून सामील व्हा')}</span><h1>{t('Skill application','कौशल आवेदन','कौशल्य अर्ज')}</h1><p>{t('Save a draft any time. Evidence is scanned, encrypted and only visible to SkillSetu reviewers. AI checks are advisory; a person decides.','कभी भी ड्राफ्ट सहेजें। प्रमाण स्कैन, एन्क्रिप्ट और केवल समीक्षकों को दिखता है।','कधीही मसुदा जतन करा. पुरावा स्कॅन व एन्क्रिप्ट होतो आणि फक्त परीक्षकांना दिसतो.')}</p></div></div>
    <div className="form-panel application"><Application locale={locale} origin={process.env.SKILLSETU_API_ORIGIN??'http://127.0.0.1:4100'}/></div>
  </div>;
}
