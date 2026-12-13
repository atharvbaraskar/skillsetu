'use client';
// Price card for one trade (PRODUCT_BLUEPRINT §7.1): the visit-charge band, the common
// jobs with their indicative labour price, and the rules that decide the final bill.
import { useEffect, useState } from 'react';
import { ErrorState, Icon, Skeleton } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { rupees } from '@skillsetu/ui/format';
import { useSession } from './session';

export type Service = {
  slug: string;
  name: { en: string; hi: string; mr: string };
  priceKind: 'fixed' | 'from';
  labourPaise: number;
  minLabourPaise: number;
  typicalMinutes: number;
};
export type TradePrices = { trade: string; visitMinPaise: number; visitMaxPaise: number; services: Service[] };
export type Catalogue = { trades: TradePrices[]; platformFeePaise: number };

/** Loads the public catalogue once per page; `retry` loads it again after an error. */
export function useCatalogue() {
  const { api } = useSession();
  const [data, setData] = useState<Catalogue | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    api<Catalogue>('/market/catalogue')
      .then((c) => live && setData(c))
      .catch((e) => live && setError(errorText(e)));
    return () => {
      live = false;
    };
  }, [api, attempt]);
  return { data, error, retry: () => { setError(''); setAttempt((n) => n + 1); } };
}

export function serviceName(s: Service, locale: 'en' | 'hi' | 'mr') {
  return locale === 'hi' ? s.name.hi : locale === 'mr' ? s.name.mr : s.name.en;
}

export function PriceCard({ trade }: { trade: string }) {
  const { locale, t } = useSession();
  const { data, error, retry } = useCatalogue();
  if (error)
    return (
      <ErrorState title={t('Prices could not be loaded', 'कीमतें लोड नहीं हो सकीं', 'किमती लोड झाल्या नाहीत')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={retry}>
        {error}
      </ErrorState>
    );
  if (!data) return <Skeleton lines={4} />;
  const card = data.trades.find((x) => x.trade === trade);
  const band = card && (card.visitMinPaise === card.visitMaxPaise ? rupees(card.visitMinPaise) : `${rupees(card.visitMinPaise)}–${rupees(card.visitMaxPaise)}`);
  const minutes = (m: number) => (m < 60 ? t(`about ${m} min`, `लगभग ${m} मिनट`, `सुमारे ${m} मिनिटे`) : t(`about ${Math.round(m / 6) / 10} h`, `लगभग ${Math.round(m / 6) / 10} घंटे`, `सुमारे ${Math.round(m / 6) / 10} तास`));
  return (
    <section className="price-card" aria-labelledby={`price-${trade}`}>
      <h2 id={`price-${trade}`}>{t('Price card', 'कीमत सूची', 'दरपत्रक')}</h2>
      {band && (
        <div className="price-visit">
          <Icon name="Receipt" size={18} />
          <div>
            <strong>{t('Visit and inspection charge', 'विज़िट और जाँच शुल्क', 'भेट आणि तपासणी शुल्क')}: {band}</strong>
            <small>{t('Waived when the work is done. Charged only if the visit ends without work.', 'काम होने पर माफ़। केवल तब लिया जाता है जब बिना काम के विज़िट खत्म हो।', 'काम झाल्यास माफ. काम न होता भेट संपली तरच आकारले जाते.')}</small>
          </div>
        </div>
      )}
      {card?.services.length ? (
        <table className="price-table">
          <thead>
            <tr>
              <th scope="col">{t('Common job', 'सामान्य काम', 'नेहमीचे काम')}</th>
              <th scope="col">{t('Labour', 'मज़दूरी', 'मजुरी')}</th>
              <th scope="col">{t('Usual time', 'आमतौर पर समय', 'साधारण वेळ')}</th>
            </tr>
          </thead>
          <tbody>
            {card.services.map((s) => (
              <tr key={s.slug}>
                <th scope="row">{serviceName(s, locale)}</th>
                <td>{s.priceKind === 'from' ? t(`from ${rupees(s.labourPaise)}`, `${rupees(s.labourPaise)} से`, `${rupees(s.labourPaise)} पासून`) : rupees(s.labourPaise)}</td>
                <td>{minutes(s.typicalMinutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">{t('No price card for this service yet. The professional gives a quote after inspection.', 'इस सेवा की कीमत सूची अभी नहीं है। पेशेवर जाँच के बाद कीमत बताएँगे।', 'या सेवेचे दरपत्रक अजून नाही. व्यावसायिक तपासणीनंतर किंमत सांगतील.')}</p>
      )}
      <ul className="price-rules">
        <li>{t('Parts and extra work are listed line by line. Work continues only after you approve each line.', 'पुर्ज़े और अतिरिक्त काम हर पंक्ति में लिखे जाते हैं। आपकी मंज़ूरी के बाद ही काम आगे बढ़ता है।', 'सुटे भाग आणि जादा काम ओळीने लिहिले जाते. प्रत्येक ओळ तुम्ही मंजूर केल्यावरच काम पुढे जाते.')}</li>
        <li>{t('Your bill is the sum of the lines you approved. Nothing else is added.', 'आपका बिल आपकी मंज़ूर की गई पंक्तियों का जोड़ है। और कुछ नहीं जुड़ता।', 'तुमचे बिल म्हणजे तुम्ही मंजूर केलेल्या ओळींची बेरीज. दुसरे काहीही जोडले जात नाही.')}</li>
        <li>{t(`Platform fee ${rupees(data.platformFeePaise)}.`, `प्लेटफ़ॉर्म शुल्क ${rupees(data.platformFeePaise)}।`, `प्लॅटफॉर्म शुल्क ${rupees(data.platformFeePaise)}.`)}</li>
      </ul>
      <p className="fine-print">
        <Icon name="Info" size={13} /> {t('Indicative prices set by SkillSetu staff for the pilot, not market rates. The professional confirms the price after seeing the work.', 'पायलट के लिए SkillSetu टीम द्वारा तय अनुमानित कीमतें, बाज़ार दर नहीं। पेशेवर काम देखकर कीमत पक्की करते हैं।', 'पायलटसाठी SkillSetu टीमने ठरवलेल्या अंदाजे किमती, बाजारभाव नाहीत. व्यावसायिक काम पाहून किंमत निश्चित करतात.')}
      </p>
    </section>
  );
}
