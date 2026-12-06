import {createRoot} from 'react-dom/client';
import '@skillsetu/ui/tokens.css';
function StaffFoundation(){return <main><section className="panel"><p className="eyebrow">Separate staff application</p><h1>SkillSetu staff console</h1><p>Local engineering preview only. Staff authentication and permissions are scheduled for later phases. No private information or staff operations are available here.</p><span className="tag">Phase 1 · No staff access implemented</span></section></main>}
createRoot(document.getElementById('root')!).render(<StaffFoundation/>);
