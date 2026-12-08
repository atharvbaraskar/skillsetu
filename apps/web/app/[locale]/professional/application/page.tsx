import {notFound} from 'next/navigation';
import Link from 'next/link';
import {isLocale,translator} from '../../../../content/catalog';
import {Application} from '../../../professional-application';
import '@skillsetu/ui/tokens.css';
export const metadata={robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;if(!isLocale(locale))notFound();
  const t=translator(locale);
  return <main className="wrap application"><Link href={'/'+locale+'/account'}>{t('Your account','आपका खाता','तुमचे खाते')}</Link>
    <h1>{t('Professional application','पेशेवर आवेदन','व्यावसायिक अर्ज')}</h1>
    <Application locale={locale} origin={process.env.SKILLSETU_API_ORIGIN??'http://127.0.0.1:4100'}/></main>;
}
