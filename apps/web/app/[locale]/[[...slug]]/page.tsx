import Image from 'next/image';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import {Icon, type IconName} from '@skillsetu/ui/kit';
import {describe, href, isLocale, localities, locales, localized, pages, paths, site, trades, translator, type Locale} from '../../../content/catalog';
import {HomeSearch, VerifiedPros} from '../../home-islands';
import {iconFor} from '../../../content/trade-icons';
import {PriceCard} from '../../price-card';
import {SupportContact} from '../../support-contact';
import {legalDocs} from '../../../content/legal';
import {RuleText} from '../../help-centre';
import {day} from '@skillsetu/ui/format';

type Params = {params: Promise<{locale:string; slug?:string[]}>};
export const dynamicParams = false;
export function generateStaticParams() {return paths.map(path => ({slug: path ? path.split('/') : []}));}
async function readRoute({params}: Params) {
  const {locale,slug} = await params;
  const path = (slug ?? []).join('/');
  if (!isLocale(locale) || !paths.includes(path)) notFound();
  return {locale,path,...describe(locale,path)};
}
export async function generateMetadata(props:Params):Promise<Metadata> {
  const {locale,path,title,summary} = await readRoute(props);
  const url=href(locale,path);
  return {title:title+' | SkillSetu',description:summary,alternates:{canonical:url,languages:Object.fromEntries(locales.map(l=>[l,href(l,path)]))},openGraph:{title,description:summary,url,type:'website',siteName:'SkillSetu',locale:locale+'_IN',images:['/brand/electrician-goa.webp']}};
}

function TradeGrid({locale}:{locale:Locale}) {
  return <div className="trade-grid">{trades.map((trade,i)=><Link className="trade-card" key={trade.slug} href={href(locale,'find')+'?trade='+trade.slug}>
    <span className={`trade-icon trade-${i%6}`}><Icon name={iconFor(trade.slug)} size={23}/></span>
    <span><strong>{localized(trade.name,locale)}</strong><small>{localized(trade.scope,locale)}</small></span>
    <Icon name="ArrowRight" size={17} className="trade-arrow"/></Link>)}</div>;
}

function Home({locale}:{locale:Locale}) {
  const t=translator(locale);
  const tradeNames=Object.fromEntries(trades.map(tr=>[tr.slug,localized(tr.name,locale)]));
  const values:[string,IconName,string,string][]=[
    ['01','ShieldCheck',t('Trust comes first','भरोसा सबसे पहले','विश्वास प्रथम'),t('Identity and each practical skill are checked separately. A human reviewer records a reason for every decision; AI only assists.','पहचान और हर व्यावहारिक कौशल की अलग जाँच होती है। हर निर्णय का कारण समीक्षक दर्ज करता है; AI केवल मदद करता है।','ओळख आणि प्रत्येक प्रत्यक्ष कौशल्य स्वतंत्रपणे तपासले जाते. प्रत्येक निर्णयाचे कारण परीक्षक नोंदवतो; AI फक्त मदत करते.')],
    ['02','Sparkles',t('Describe it, don’t diagnose it','बताइए, पहचानने की ज़रूरत नहीं','सांगा, ओळखण्याची गरज नाही'),t('Write the problem in English, Hindi, Marathi or Hinglish. SkillSetu suggests the trade and the skills to look for; you confirm it.','अंग्रेज़ी, हिंदी, मराठी या हिंग्लिश में लिखें। स्किलसेतु सेवा और कौशल सुझाता है; आप पुष्टि करते हैं।','इंग्रजी, हिंदी, मराठी किंवा हिंग्लिशमध्ये लिहा. स्किलसेतू सेवा आणि कौशल्ये सुचवते; तुम्ही खात्री करता.')],
    ['03','HeartHandshake',t('Fair to skilled professionals','कुशल पेशेवरों के साथ न्याय','कुशल व्यावसायिकांना न्याय'),t('Ranking puts the right verified skill before mere distance, and new professionals start from a neutral trust score.','रैंकिंग में सही सत्यापित कौशल दूरी से पहले आता है, और नए पेशेवर तटस्थ भरोसा अंक से शुरू करते हैं।','क्रमवारीत योग्य सत्यापित कौशल्य अंतरापेक्षा आधी येते आणि नवीन व्यावसायिक तटस्थ विश्वास गुणांपासून सुरू करतात.')],
  ];
  return <div>
    <section className="hero">
      <div className="hero-grid">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot"></span> {t('PUNE PILOT · YOUR NEIGHBOURHOOD, YOUR EXPERTS','पुणे पायलट · आपका मोहल्ला, आपके विशेषज्ञ','पुणे पायलट · तुमचा परिसर, तुमचे तज्ज्ञ')}</div>
          <h1>{t('Good work starts','अच्छा काम शुरू होता है','चांगले काम सुरू होते')}<br/>{t('with','','')} <em>{t('good trust.','भरोसे से।','विश्वासाने.')}</em></h1>
          <p className="hero-lead">{t('Tell us what went wrong. We suggest the right trade and show professionals whose skills a SkillSetu reviewer has actually checked.','बताइए क्या खराब है। हम सही सेवा सुझाते हैं और ऐसे पेशेवर दिखाते हैं जिनके कौशल की समीक्षक ने सच में जाँच की है।','काय बिघडले ते सांगा. आम्ही योग्य सेवा सुचवतो आणि ज्यांचे कौशल्य परीक्षकाने खरोखर तपासले आहे असे व्यावसायिक दाखवतो.')}</p>
          <HomeSearch/>
          <div className="hero-trust"><span><Icon name="ShieldCheck" size={16}/> {t('Reviewer-verified skills','समीक्षक-सत्यापित कौशल','परीक्षक-सत्यापित कौशल्य')}</span><span><Icon name="Star" size={16}/> {t('Reviews only from real jobs','केवल असली कामों की समीक्षा','फक्त खऱ्या कामांचे अभिप्राय')}</span><span><Icon name="Languages" size={16}/> {t('English · हिंदी · मराठी','English · हिंदी · मराठी','English · हिंदी · मराठी')}</span></div>
          <div className="hero-social"><div className="avatar-stack"><span>R</span><span>S</span><span>M</span><span>+</span></div><div><strong>{t('Good people. Good work.','अच्छे लोग। अच्छा काम।','चांगली माणसे. चांगले काम.')}</strong><small>{t('Helping neighbours find the right skills.','पड़ोसियों को सही हुनर ढूँढने में मदद।','शेजाऱ्यांना योग्य कौशल्य शोधण्यास मदत.')}</small></div></div>
        </div>
        <div className="hero-art">
          <div className="art-orbit orbit-one"></div><div className="art-orbit orbit-two"></div>
          <div className="art-blob"></div>
          <figure className="hero-photo"><Image src="/brand/electrician-goa.webp" alt={t('An electrician at work','काम करता इलेक्ट्रिशियन','काम करणारा इलेक्ट्रिशियन')} width={1280} height={720} priority sizes="(max-width: 760px) 80vw, 40vw"/><figcaption><a href="https://commons.wikimedia.org/wiki/File:Electrician_at_work,_Goa,_India.jpg">Frederick Noronha</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></figcaption></figure>
          <div className="floating-card verified-card"><span className="float-icon"><Icon name="BadgeCheck" size={21}/></span><div><strong>{t('Trust, built in','भरोसा, शुरू से','विश्वास, सुरुवातीपासून')}</strong><small>{t('Skill-by-skill verification','हर कौशल की जाँच','प्रत्येक कौशल्याची तपासणी')}</small></div><Icon name="CheckCircle2" size={19} className="green-icon"/></div>
          <div className="floating-card rating-card"><div className="mini-stars">★★★★★</div><strong>{t('Skill meets reliability','हुनर और भरोसा','कौशल्य आणि विश्वास')}</strong><small>{t('Reviews from real jobs','असली कामों से समीक्षा','खऱ्या कामांचे अभिप्राय')}</small></div>
          <div className="art-caption"><span className="caption-line"></span> {t('SKILLED HANDS, STRONGER COMMUNITIES','कुशल हाथ, मज़बूत समुदाय','कुशल हात, सक्षम समुदाय')}</div>
        </div>
      </div>
      <div className="hero-bottom"><span>{t('REPAIRS MADE MORE REASSURING','मरम्मत अब ज़्यादा भरोसेमंद','दुरुस्ती आता अधिक विश्वासार्ह')}</span><span className="hero-bottom-line"></span><span>{t('LOCAL SKILLS. REAL TRUST.','स्थानीय हुनर। सच्चा भरोसा।','स्थानिक कौशल्य. खरा विश्वास.')}</span></div>
    </section>

    <section className="section intro-section">
      <div className="section-kicker">{t('THE SKILLSETU DIFFERENCE','स्किलसेतु की खासियत','स्किलसेतूचे वेगळेपण')}</div>
      <div className="intro-row"><h2>{t('Finding help should','मदद ढूँढना','मदत शोधणे')}<br/>{t('feel','होना चाहिए','असावे')} <em>{t('simple.','आसान।','सोपे.')}</em></h2><p>{t('No more guessing who to call. Describe the problem, compare verified professionals with clear reasons, and choose the person who feels right for the job.','किसे बुलाएँ, इसका अंदाज़ा अब नहीं। समस्या बताइए, कारणों सहित सत्यापित पेशेवरों की तुलना करें और सही व्यक्ति चुनें।','कोणाला बोलवायचे याचा अंदाज आता नको. समस्या सांगा, कारणांसह सत्यापित व्यावसायिकांची तुलना करा आणि योग्य व्यक्ती निवडा.')}</p></div>
      <div className="value-grid">{values.map(([n,icon,title,text])=><article className="value-card" key={n}><div className="value-top"><span>{n}</span><Icon name={icon} size={23}/></div><h3>{title}</h3><p>{text}</p></article>)}</div>
    </section>

    <section className="trade-section"><div className="section trade-inner">
      <div className="section-kicker">{t('HELP FOR THE EVERYDAY','रोज़मर्रा की मदद','रोजच्या कामांसाठी मदत')}</div>
      <div className="trade-heading"><h2>{t('What needs','क्या','काय')} <em>{t('fixing?','ठीक कराना है?','दुरुस्त करायचे?')}</em></h2><p>{t('From a dripping tap to a stubborn switch, start with what you know.','टपकते नल से अटके स्विच तक, जो पता है वहीं से शुरू करें।','गळणाऱ्या नळापासून अडकलेल्या स्विचपर्यंत, जे माहीत आहे तिथून सुरू करा.')}</p></div>
      <TradeGrid locale={locale}/>
    </div></section>

    <section className="section workers-section" id="find-workers">
      <div className="section-kicker">{t('MEET YOUR LOCAL PROFESSIONALS','अपने स्थानीय पेशेवरों से मिलें','तुमच्या स्थानिक व्यावसायिकांना भेटा')}</div>
      <div className="workers-heading"><div><h2>{t('Good hands.','अच्छे हाथ।','चांगले हात.')}<br/><em>{t('Honest work.','ईमानदार काम।','प्रामाणिक काम.')}</em></h2><p>{t('Only professionals with reviewer-confirmed skills are listed.','केवल समीक्षक-पुष्ट कौशल वाले पेशेवर दिखाए जाते हैं।','फक्त परीक्षकाने खात्री केलेल्या कौशल्यांचे व्यावसायिक दाखवले जातात.')}</p></div>
        <Link className="btn btn-outline" href={href(locale,'find')}><Icon name="Search" size={16}/> {t('Match me with a professional','मुझे पेशेवर से मिलाएँ','मला व्यावसायिक सुचवा')}</Link></div>
      <VerifiedPros tradeNames={tradeNames}/>
    </section>

    <section className="trust-band"><div className="trust-band-inner"><div><span className="section-kicker">{t('A BETTER WAY TO FIND HELP','मदद पाने का बेहतर तरीका','मदत मिळवण्याचा चांगला मार्ग')}</span><h2>{t('Trust isn’t a bonus.','भरोसा अतिरिक्त नहीं।','विश्वास हा बोनस नाही.')}<br/><em>{t('It’s the starting point.','यही शुरुआत है।','तीच सुरुवात आहे.')}</em></h2></div>
      <div className="trust-points"><span><Icon name="CheckCircle2"/> {t('Identity and practical skill checked separately','पहचान और व्यावहारिक कौशल की अलग जाँच','ओळख आणि प्रत्यक्ष कौशल्याची स्वतंत्र तपासणी')}</span><span><Icon name="CheckCircle2"/> {t('Start code at the door before work begins','काम से पहले दरवाज़े पर स्टार्ट कोड','काम सुरू होण्यापूर्वी दारात स्टार्ट कोड')}</span><span><Icon name="CheckCircle2"/> {t('Extra work only with your approval','अतिरिक्त काम केवल आपकी मंज़ूरी से','अतिरिक्त काम फक्त तुमच्या मंजुरीने')}</span>
      <Link className="btn btn-light" href={href(locale,'how-it-works')}>{t('See how it works','देखें यह कैसे काम करता है','हे कसे चालते ते पहा')} <Icon name="ArrowRight" size={16}/></Link></div></div></section>

    <section className="section reviews-section"><div className="section-kicker">{t('FOR SKILLED PROFESSIONALS','कुशल पेशेवरों के लिए','कुशल व्यावसायिकांसाठी')}</div>
      <div className="review-heading"><h2>{t('Good work gets','अच्छा काम','चांगले काम')} <em>{t('remembered.','याद रहता है।','लक्षात राहते.')}</em></h2><p>{t('Prove a skill once, get matched to jobs that need it, and build a trust record you own.','एक बार कौशल साबित करें, सही काम पाएँ और अपना भरोसा रिकॉर्ड बनाएँ।','एकदा कौशल्य सिद्ध करा, योग्य कामे मिळवा आणि स्वतःचा विश्वास रेकॉर्ड तयार करा.')}</p></div>
      <div className="value-grid">{([['UserPlus',t('Join as a professional','पेशेवर के रूप में जुड़ें','व्यावसायिक म्हणून सामील व्हा'),t('Create an account, verify your email and phone, then fill the skill application.','खाता बनाएँ, ईमेल और फ़ोन सत्यापित करें, फिर कौशल आवेदन भरें।','खाते तयार करा, ईमेल व फोन सत्यापित करा, मग कौशल्य अर्ज भरा.')],['Video',t('Show your skill safely','सुरक्षित तरीके से कौशल दिखाएँ','सुरक्षितपणे कौशल्य दाखवा'),t('Upload ID and a short practice video for each skill. Files stay encrypted and private.','हर कौशल के लिए पहचान और छोटा अभ्यास वीडियो अपलोड करें। फ़ाइलें एन्क्रिप्टेड और निजी रहती हैं।','प्रत्येक कौशल्यासाठी ओळखपत्र आणि छोटा सराव व्हिडिओ अपलोड करा. फाइल्स एन्क्रिप्टेड व खाजगी राहतात.')],['ClipboardList',t('Get matched jobs','मिलते-जुलते काम पाएँ','जुळणारी कामे मिळवा'),t('Accept requests, start with the customer’s code, add extra work for approval and get paid.','अनुरोध स्वीकारें, ग्राहक के कोड से शुरू करें, अतिरिक्त काम मंज़ूरी हेतु जोड़ें और भुगतान पाएँ।','विनंत्या स्वीकारा, ग्राहकाच्या कोडने सुरू करा, अतिरिक्त काम मंजुरीसाठी जोडा आणि पैसे मिळवा.')]] as [IconName,string,string][]).map(([icon,title,text],i)=><article className="value-card" key={title}><div className="value-top"><span>0{i+1}</span><Icon name={icon} size={23}/></div><h3>{title}</h3><p>{text}</p></article>)}</div>
      <div className="center-row"><Link className="btn btn-outline" href={href(locale,'account')+'?mode=register&role=professional'}>{t('Join as a professional','पेशेवर के रूप में जुड़ें','व्यावसायिक म्हणून सामील व्हा')} <Icon name="ArrowRight" size={16}/></Link></div>
    </section>

    <section className="final-cta"><div className="cta-mark"><Icon name="HeartHandshake" size={30}/></div><div><h2>{t('Let’s get the right help','आइए सही मदद','चला योग्य मदत')}<br/>{t('to your doorstep.','आपके दरवाज़े तक लाएँ।','तुमच्या दारापर्यंत आणूया.')}</h2><p>{t('Start with the problem. We’ll help you find the skills.','समस्या से शुरू करें। हुनर ढूँढने में हम मदद करेंगे।','समस्येपासून सुरू करा. कौशल्य शोधण्यात आम्ही मदत करू.')}</p></div><Link className="btn btn-primary" href={href(locale,'find')}>{t('Find a professional','पेशेवर खोजें','व्यावसायिक शोधा')} <Icon name="ArrowRight" size={16}/></Link></section>
  </div>;
}

function HowItWorks({locale,title,summary}:{locale:Locale;title:string;summary:string}) {
  const t=translator(locale);
  const steps:[IconName,string,string][]=[
    ['MessageCircle',t('Tell us what happened','बताइए क्या हुआ','काय झाले ते सांगा'),t('Describe the repair in simple words, in English, Hindi, Marathi or Hinglish. You don’t need the technical name.','सरल शब्दों में बताइए, अंग्रेज़ी, हिंदी, मराठी या हिंग्लिश में। तकनीकी नाम ज़रूरी नहीं।','सोप्या शब्दांत सांगा, इंग्रजी, हिंदी, मराठी किंवा हिंग्लिशमध्ये. तांत्रिक नाव लागत नाही.')],
    ['Sparkles',t('Confirm the trade','सेवा की पुष्टि करें','सेवेची खात्री करा'),t('The SkillSetu AI suggests a trade, the skills to look for and how urgent it seems. You can correct it or pick a trade yourself.','स्किलसेतु AI सेवा, ज़रूरी कौशल और तात्कालिकता सुझाता है। आप इसे बदल सकते हैं या खुद चुन सकते हैं।','स्किलसेतू AI सेवा, आवश्यक कौशल्ये आणि तातडी सुचवते. तुम्ही ते बदलू शकता किंवा स्वतः निवडू शकता.')],
    ['ShieldCheck',t('Choose with reasons','कारणों के साथ चुनें','कारणांसह निवडा'),t('Only reviewer-approved professionals appear, ranked by verified skill fit, trust, distance and experience, with the reasons shown.','केवल समीक्षक-स्वीकृत पेशेवर दिखते हैं, सत्यापित कौशल, भरोसे, दूरी और अनुभव के क्रम में, कारणों सहित।','फक्त परीक्षक-मान्य व्यावसायिक दिसतात, सत्यापित कौशल्य, विश्वास, अंतर आणि अनुभवानुसार, कारणांसह.')],
    ['KeyRound',t('Book and start safely','बुक करें और सुरक्षित शुरू करें','बुक करा आणि सुरक्षित सुरू करा'),t('Book now or for later. When the professional accepts, you get a 4-digit start code to share at the door.','अभी या बाद के लिए बुक करें। स्वीकार होने पर आपको दरवाज़े पर बताने के लिए 4 अंकों का कोड मिलता है।','आता किंवा नंतरसाठी बुक करा. स्वीकारल्यावर दारात सांगण्यासाठी 4 अंकी कोड मिळतो.')],
    ['Receipt',t('Approve, pay and review','मंज़ूरी, भुगतान और समीक्षा','मंजुरी, पेमेंट आणि अभिप्राय'),t('Extra work needs your approval. Pay after the job against an itemised bill, then rate the work to build a fair record.','अतिरिक्त काम आपकी मंज़ूरी से। काम के बाद मदवार बिल पर भुगतान करें और रेटिंग दें।','अतिरिक्त काम तुमच्या मंजुरीने. कामानंतर तपशीलवार बिलानुसार पैसे द्या आणि रेटिंग द्या.')],
  ];
  return <div className="subpage"><div className="subpage-hero"><span className="section-kicker">{t('A SIMPLE, PEOPLE-FIRST PROCESS','सरल, लोगों-पहले प्रक्रिया','सोपी, लोक-प्रथम प्रक्रिया')}</span><h1>{title}</h1><p>{summary}</p><Link className="btn btn-primary" href={href(locale,'find')}>{t('Find a professional','पेशेवर खोजें','व्यावसायिक शोधा')} <Icon name="ArrowRight" size={16}/></Link></div>
    <div className="steps-list">{steps.map(([icon,h,p],i)=><div className="step-row" key={h}><div className="step-number">0{i+1}</div><div className="step-line"></div><div className="step-copy"><h2>{h}</h2><p>{p}</p></div><div className="step-icon"><Icon name={icon}/></div></div>)}</div>
    <div className="subpage-note"><Icon name="ShieldCheck" size={22}/><div><strong>{t('Human judgement matters.','मानवीय निर्णय ज़रूरी है।','मानवी निर्णय महत्त्वाचा.')}</strong><p>{t('Automated checks can flag concerns, but every verification decision is made and explained by a SkillSetu reviewer.','स्वचालित जाँच चिंताएँ बता सकती है, पर हर सत्यापन निर्णय समीक्षक लेता और समझाता है।','स्वयंचलित तपासणी शंका दाखवू शकते, पण प्रत्येक निर्णय परीक्षक घेतो व स्पष्ट करतो.')}</p></div></div></div>;
}

export default async function PublicPage(props:Params) {
  const {locale,path,title,summary} = await readRoute(props);
  const t=translator(locale);
  const structured = {'@context':'https://schema.org','@type':path==='services'?'CollectionPage':'WebPage',name:title,inLanguage:locale,url:new URL(href(locale,path),site).href};
  const ld=<script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(structured).replace(/</g,'\\u003c')}}/>;
  if (!path) return <>{ld}<Home locale={locale}/></>;
  if (path==='how-it-works') return <>{ld}<HowItWorks locale={locale} title={title} summary={summary}/></>;
  const page=pages.find(p=>p.slug===path);
  const trade=trades.find(p=>'services/'+p.slug===path);
  const legal=legalDocs.find(d=>d.slug===path);
  const nav=(key:string)=> <Link key={key} className="chip" href={href(locale,key)}>{describe(locale,key).title}</Link>;
  if (path==='services') return <>{ld}<div className="subpage"><div className="subpage-hero"><span className="section-kicker">{t('SERVICE DIRECTORY','सेवा निर्देशिका','सेवा निर्देशिका')}</span><h1>{title}</h1><p>{summary}</p></div><div className="u-mt-24"><TradeGrid locale={locale}/></div></div></>;
  return <>{ld}<div className="article-page">
    <Link className="back-link" href={trade?href(locale,'services'):href(locale)}><Icon name="ArrowLeft" size={15}/> {trade?t('All services','सभी सेवाएँ','सर्व सेवा'):'SkillSetu'}</Link>
    <div className="dashboard-heading"><div><span className="section-kicker">{trade?t('SERVICE GUIDE','सेवा गाइड','सेवा मार्गदर्शक'):t('SKILLSETU','स्किलसेतु','स्किलसेतू')}</span><h1>{title}</h1><p className="lead">{summary}</p></div>{trade&&<span className="trade-icon trade-0" style={{width:58,height:58}}><Icon name={iconFor(trade.slug)} size={28}/></span>}</div>
    <div className="article-body">
      {legal && <p className="preview-flag"><Icon name="Info" size={13}/> {t('Draft for an academic project; not legal advice','एक शैक्षणिक प्रोजेक्ट का मसौदा; कानूनी सलाह नहीं','शैक्षणिक प्रकल्पाचा मसुदा; कायदेशीर सल्ला नाही')} · {t('Last updated','अंतिम अपडेट','शेवटचे अद्यतन')} {day(legal.updated+'T12:00:00+05:30',locale)}</p>}
      {legal ? legal.sections.map(s=><section key={s.h[0]}><h2>{localized(s.h,locale)}</h2>{s.p.map(words=><p key={words[0]}><RuleText text={localized(words,locale)}/></p>)}</section>)
        : page && <p>{localized(page.detail,locale)}</p>}
      {path==='contact' && <SupportContact locale={locale}/>}
      {path==='coverage' && <><h2>{t('Areas we serve in Pune','पुणे में हमारे सेवा क्षेत्र','पुण्यातील आमचे सेवा क्षेत्र')}</h2><div className="related-links">{localities.map(l=><Link key={l.slug} className="chip" href={href(locale,'pune/'+l.slug)}>{localized(l.name,locale)}</Link>)}</div></>}
      {trade && <><h2>{t('What to note','क्या ध्यान दें','काय नोंदवावे')}</h2><p>{localized(trade.question,locale)}</p><PriceCard trade={trade.slug}/>
        <h2>{t('By area','इलाके के अनुसार','परिसरानुसार')}</h2><div className="related-links">{localities.map(l=><Link key={l.slug} className="chip" href={href(locale,'pune/'+l.slug+'/'+trade.slug)}>{localized(l.name,locale)}</Link>)}</div>
        <p><Link className="btn btn-primary" href={href(locale,'find')+'?trade='+trade.slug}>{t('Find a verified professional','सत्यापित पेशेवर खोजें','सत्यापित व्यावसायिक शोधा')} <Icon name="ArrowRight" size={16}/></Link></p></>}
      <div className="related-links">{(legal?legalDocs.map(d=>d.slug).filter(s=>s!==path):path==='contact'?['help','guides']:['services','help']).map(nav)}</div>
    </div></div></>;
}
