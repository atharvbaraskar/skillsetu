import {Suspense} from 'react';
import {Skeleton} from '@skillsetu/ui/kit';
import {HelpRequests} from '../../../help-centre';
export const metadata = {title: 'Your help requests | SkillSetu', robots: {index: false, follow: false}};
export default function Page() {return <Suspense fallback={<div className="dashboard-page"><Skeleton lines={4}/></div>}><HelpRequests/></Suspense>;}
