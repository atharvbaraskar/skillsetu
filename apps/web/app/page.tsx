import Image from 'next/image';
import { messages } from '@skillsetu/i18n';
export default function Home(){return <main id="main"><div className="panel"><Image className="brand" src="/brand/skillsetu-logo.png" width={1254} height={1254} alt="SkillSetu bridge logo" priority style={{height:'auto'}}/><p className="eyebrow">{messages.en.foundation}</p><h1>{messages.en.title}</h1><p>{messages.en.description}</p><span className="tag">Local development · Phase 1</span><p>This engineering preview does not yet accept registrations or bookings.</p></div></main>}
