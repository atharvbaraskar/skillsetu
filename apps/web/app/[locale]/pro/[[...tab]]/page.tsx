import {notFound} from 'next/navigation';
import {ProDashboard} from '../../../pro-page';
export const metadata={title:'Professional workspace | SkillSetu',robots:{index:false,follow:false}};
export const dynamicParams=false;
const tabs=['overview','jobs','earnings','history','profile'] as const;
export function generateStaticParams(){return [{tab:[]},{tab:['jobs']},{tab:['earnings']},{tab:['history']},{tab:['profile']}];}
export default async function Page({params}:{params:Promise<{tab?:string[]}>}){
  const {tab}=await params;
  const current=(tab?.[0] ?? 'overview') as typeof tabs[number];
  if(!tabs.includes(current)||(tab?.length??0)>1)notFound();
  return <ProDashboard tab={current}/>;
}
