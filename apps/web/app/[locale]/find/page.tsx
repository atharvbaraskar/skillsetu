import {Suspense} from 'react';
import {Skeleton} from '@skillsetu/ui/kit';
import {FindPage} from '../../find-page';
export const metadata={title:'Find a verified professional | SkillSetu'};
export default function Page(){return <Suspense fallback={<div className="dashboard-page"><Skeleton lines={4}/></div>}><FindPage/></Suspense>;}
