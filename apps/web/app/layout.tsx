import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@skillsetu/ui/tokens.css';
export const metadata: Metadata = {title:'SkillSetu | Engineering foundation',description:'Local development foundation for SkillSetu.',robots:{index:false,follow:false}};
export default function RootLayout({children}:{children:ReactNode}) {return <html lang="en"><body><a className="skip" href="#main">Skip to content</a>{children}</body></html>}
