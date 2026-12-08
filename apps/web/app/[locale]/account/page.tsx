import Link from 'next/link';
import {notFound} from 'next/navigation';
import {AccountPanel} from '@skillsetu/ui/account';
import '@skillsetu/ui/tokens.css';
import {isLocale,translator} from '../../../content/catalog';
export const metadata={robots:{index:false,follow:false}};
export default async function Account({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  if(!isLocale(locale))notFound();
  const t=translator(locale);
  return <main className="wrap"><Link href={'/'+locale}>SkillSetu</Link>
    <h1>{t('Your account','आपका खाता','तुमचे खाते')}</h1>
    <AccountPanel locale={locale} apiOrigin={process.env.SKILLSETU_API_ORIGIN??'http://127.0.0.1:4100'}/>
  </main>;
}
