export const locales = ['en','hi','mr'] as const;
export type Locale = typeof locales[number];
export const messages = {
  en:{foundation:'Engineering foundation',title:'A bridge to trusted local skills',description:'SkillSetu is being built for customers and skilled professionals in Pune.'},
  hi:{foundation:'तकनीकी आधार',title:'विश्वसनीय स्थानीय कौशल तक सेतु',description:'स्किलसेतु पुणे के ग्राहकों और कुशल पेशेवरों के लिए बनाया जा रहा है।'},
  mr:{foundation:'तांत्रिक पाया',title:'विश्वसनीय स्थानिक कौशल्यांचा सेतू',description:'स्किलसेतू पुण्यातील ग्राहक आणि कुशल व्यावसायिकांसाठी तयार होत आहे.'},
} satisfies Record<Locale,Record<string,string>>;
export const formatINR = (paise:number, locale:Locale='en') => new Intl.NumberFormat(({en:'en-IN',hi:'hi-IN',mr:'mr-IN'})[locale],{style:'currency',currency:'INR'}).format(paise/100);
