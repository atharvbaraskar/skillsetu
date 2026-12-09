import {Suspense} from 'react';
import {Skeleton} from '@skillsetu/ui/kit';
import {AuthPage} from '../../auth-page';
export const metadata={title:'Your account | SkillSetu',robots:{index:false,follow:false}};
export default function Account(){return <Suspense fallback={<div className="dashboard-page"><Skeleton lines={4}/></div>}><AuthPage/></Suspense>;}
