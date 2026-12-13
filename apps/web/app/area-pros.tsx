'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ErrorState, Icon, Skeleton } from '@skillsetu/ui/kit';
import { useSession } from './session';

interface Pro { id: string; name: string; initials: string; coversArea: boolean | null; trust: { value: number; isNew: boolean } }

/** Live count of verified professionals who serve this area (real data only; none means none). */
export function AreaPros({ locality, localityName, trade, tradeName }: { locality: string; localityName: string; trade?: string; tradeName?: string }) {
  const { api, t, locale, setPlace } = useSession();
  const router = useRouter();
  const [pros, setPros] = useState<Pro[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setPros(null);
    setFailed(false);
    api<{ professionals: Pro[] }>(`/market/professionals?locality=${encodeURIComponent(locality)}${trade ? '&trade=' + encodeURIComponent(trade) : ''}`)
      .then((r) => live && setPros(r.professionals.filter((p) => p.coversArea)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, locality, trade, attempt]);
  function find() {
    setPlace({ slug: locality, name: localityName });
    router.push(`/${locale}/find${trade ? '?trade=' + trade : ''}`);
  }
  if (failed) return <ErrorState title={t('Professionals could not load', 'पेशेवर लोड नहीं हुए', 'व्यावसायिक लोड झाले नाहीत')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => setAttempt((n) => n + 1)} />;
  if (!pros) return <Skeleton lines={2} />;
  const n = pros.length;
  return (
    <div className="area-pros">
      <p className="area-count" role="status">
        <Icon name="ShieldCheck" size={18} />
        {n === 0
          ? t(`No verified professional serves ${localityName} for this yet. You can still search nearby areas.`, `अभी ${localityName} में इसके लिए कोई सत्यापित पेशेवर नहीं है। आप पास के इलाकों में खोज सकते हैं।`, `अद्याप ${localityName} मध्ये यासाठी कोणताही सत्यापित व्यावसायिक नाही. तुम्ही जवळच्या परिसरात शोधू शकता.`)
          : t(`${n >= 12 ? '12 or more' : n} verified ${n === 1 ? 'professional serves' : 'professionals serve'} ${localityName}.`, `${n >= 12 ? '12 या अधिक' : n} सत्यापित पेशेवर ${localityName} में काम करते हैं।`, `${n >= 12 ? '12 किंवा अधिक' : n} सत्यापित व्यावसायिक ${localityName} मध्ये काम करतात.`)}
      </p>
      {n > 0 && (
        <ul className="area-pro-list">
          {pros.slice(0, 6).map((p) => (
            <li key={p.id}><Link href={`/${locale}/professionals/${p.id}`}><span className="worker-avatar small-avatar mint" aria-hidden="true">{p.initials}</span><span><strong>{p.name}</strong><small>{p.trust.isNew ? t('New professional', 'नए पेशेवर', 'नवीन व्यावसायिक') : `★ ${p.trust.value.toFixed(1)}`}</small></span></Link></li>
          ))}
        </ul>
      )}
      <button className="btn btn-primary" type="button" onClick={find}>
        {tradeName ? t(`Find ${tradeName.toLowerCase()} in ${localityName}`, `${localityName} में ${tradeName} खोजें`, `${localityName} मध्ये ${tradeName} शोधा`) : t(`Find a professional in ${localityName}`, `${localityName} में पेशेवर खोजें`, `${localityName} मध्ये व्यावसायिक शोधा`)} <Icon name="ArrowRight" size={16} />
      </button>
    </div>
  );
}
