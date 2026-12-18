'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState, ErrorState, Icon, Skeleton, StatCard, StatusBadge, useToast } from '@skillsetu/ui/kit';
import { errorText } from '@skillsetu/ui/api';
import { day, rupees, type Lang } from '@skillsetu/ui/format';
import { useSession } from './session';
import { ReceiptDownload } from './payments';

// Professional earnings (closed bookings by week or month) and job history with reviews received.

interface Bucket { start: string; jobs: number; totalPaise: number; cashPaise: number; onlinePaise: number }
interface Earnings {
  period: 'week' | 'month';
  buckets: Bucket[];
  current: Bucket;
  allTime: { jobs: number; totalPaise: number };
  waiting: { jobs: number; totalPaise: number };
  disputedJobs: number;
  commissionPaise: number;
}
interface Job {
  id: string;
  ref: string;
  status: string;
  trade: string;
  service: { slug: string; en: string; hi: string; mr: string } | null;
  localityName: string | null;
  finishedAt: string;
  totalPaise: number;
  paymentMethod: string | null;
  review: { rating: number; comment: string; tags: string[]; at: string } | null;
}
interface History { page: number; more: boolean; reviews: { count: number; average: number | null }; jobs: Job[] }

const IST = 'Asia/Kolkata';
const tag = (lang: Lang) => `${lang}-IN-u-nu-latn`;
/** Bucket starts are India dates (YYYY-MM-DD): label them without shifting the day. */
const bucketLabel = (start: string, period: 'week' | 'month', lang: Lang) =>
  new Date(start + 'T12:00:00+05:30').toLocaleDateString(tag(lang), period === 'week' ? { timeZone: IST, day: 'numeric', month: 'short' } : { timeZone: IST, month: 'short', year: '2-digit' });
/** A clean axis top: 1, 2 or 5 × a power of ten, in rupees. */
function niceTop(maxPaise: number) {
  const r = Math.max(100, maxPaise / 100);
  const p = 10 ** Math.floor(Math.log10(r));
  const top = [1, 2, 5, 10].map((m) => m * p).find((v) => v >= r) ?? 10 * p;
  return top * 100;
}
const compact = (paise: number) => {
  const r = paise / 100;
  return r >= 100000 ? `₹${(r / 100000).toLocaleString('en-IN', { maximumFractionDigits: 1 })}L` : r >= 10000 ? `₹${(r / 1000).toLocaleString('en-IN', { maximumFractionDigits: 0 })}K` : rupees(paise);
};
/** Spreadsheet-safe CSV cell: quoted, and a leading = + - @ cannot start a formula. */
const cell = (v: string | number) => {
  const s = String(v);
  return '"' + (/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
};
const serviceName = (j: Job, lang: Lang) => (j.service ? (lang === 'hi' ? j.service.hi : lang === 'mr' ? j.service.mr : j.service.en) : j.trade);
const paidBy = (m: string | null, t: (en: string, hi: string, mr: string) => string) =>
  m === 'cash' ? t('Cash', 'नकद', 'रोख') : m === 'razorpay' ? t('Online (test mode)', 'ऑनलाइन (टेस्ट मोड)', 'ऑनलाइन (टेस्ट मोड)') : m === 'upi-simulated' ? t('UPI (simulated)', 'UPI (नकली)', 'UPI (बनावट)') : t('Not paid yet', 'अभी भुगतान नहीं', 'अजून पैसे नाहीत');

export function EarningsView() {
  const { api, t, locale } = useSession();
  const toast = useToast();
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const [data, setData] = useState<Earnings | null>(null);
  const [error, setError] = useState('');
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const load = useCallback(async () => {
    setError('');
    try {
      setData(await api<Earnings>(`/market/pro/earnings?period=${period}`));
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, period]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  async function exportCsv() {
    if (!data) return;
    setExporting(true);
    try {
      const h = await api<History>(`/market/pro/history?size=500&since=${data.buckets[0]!.start}`);
      const rows = h.jobs.filter((j) => j.status === 'Closed');
      const lines = [
        [t('Reference', 'संदर्भ', 'संदर्भ'), t('Closed on', 'बंद हुआ', 'बंद झाले'), t('Service', 'सेवा', 'सेवा'), t('Area', 'इलाका', 'परिसर'), t('Amount (INR)', 'राशि (INR)', 'रक्कम (INR)'), t('Paid by', 'भुगतान', 'पैसे')].map(cell).join(','),
        ...rows.map((j) => [j.ref, day(j.finishedAt, locale), serviceName(j, locale), j.localityName ?? '', (j.totalPaise / 100).toFixed(2), paidBy(j.paymentMethod, t)].map(cell).join(',')),
      ];
      const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `skillsetu-earnings-${data.buckets[0]!.start}-to-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast(t(`Exported ${rows.length} closed jobs.`, `${rows.length} बंद काम निर्यात हुए।`, `${rows.length} बंद कामे निर्यात झाली.`));
    } catch (e) {
      toast(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  const periods = (
    <div className="filter-pills" role="group" aria-label={t('Group by', 'समूह', 'गट')}>
      {(['week', 'month'] as const).map((p) => (
        <button key={p} className={period === p ? 'pill active' : 'pill'} aria-pressed={period === p} onClick={() => setPeriod(p)}>
          {p === 'week' ? t('By week', 'साप्ताहिक', 'आठवड्यानुसार') : t('By month', 'मासिक', 'महिन्यानुसार')}
        </button>
      ))}
    </div>
  );
  if (error) return <>{periods}<ErrorState title={t('Earnings could not load', 'कमाई लोड नहीं हुई', 'कमाई लोड झाली नाही')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load()}>{error}</ErrorState></>;
  if (!data) return <>{periods}<Skeleton lines={6} /></>;
  const unit = period === 'week' ? t('this week', 'इस सप्ताह', 'या आठवड्यात') : t('this month', 'इस महीने', 'या महिन्यात');
  const top = niceTop(Math.max(...data.buckets.map((b) => b.totalPaise)));
  const last = data.buckets.length - 1;
  const shown = hover !== null ? data.buckets.at(hover) : null;
  return (
    <>
      {periods}
      <div className="stats-grid">
        <StatCard icon="Wallet" label={t('Earned', 'कमाई', 'कमाई') + ' ' + unit} value={rupees(data.current.totalPaise)} note={t(`${data.current.jobs} closed jobs`, `${data.current.jobs} बंद काम`, `${data.current.jobs} बंद कामे`)} />
        <StatCard icon="BadgeCheck" label={t('All time', 'अब तक', 'आतापर्यंत')} value={rupees(data.allTime.totalPaise)} note={t(`${data.allTime.jobs} closed jobs`, `${data.allTime.jobs} बंद काम`, `${data.allTime.jobs} बंद कामे`)} />
        <StatCard icon="Clock3" label={t('Waiting for the customer', 'ग्राहक की प्रतीक्षा', 'ग्राहकाची प्रतीक्षा')} value={rupees(data.waiting.totalPaise)} note={t(`${data.waiting.jobs} finished, not yet confirmed or paid`, `${data.waiting.jobs} पूरे, अभी पुष्टि या भुगतान नहीं`, `${data.waiting.jobs} पूर्ण, अजून पुष्टी किंवा पैसे नाहीत`)} />
        <StatCard icon="ShieldCheck" label={t('SkillSetu commission', 'SkillSetu कमीशन', 'SkillSetu कमिशन')} value={rupees(data.commissionPaise)} note={t('None in the pilot', 'पायलट में कोई नहीं', 'पायलटमध्ये नाही')} />
      </div>
      {data.allTime.jobs === 0 ? (
        <EmptyState icon="Wallet" title={t('No closed jobs yet', 'अभी कोई बंद काम नहीं', 'अजून बंद कामे नाहीत')}>
          {t('Earnings appear here when a job closes: after the customer confirms and pays.', 'ग्राहक के पुष्टि और भुगतान के बाद काम बंद होने पर कमाई यहाँ दिखेगी।', 'ग्राहकाने पुष्टी करून पैसे दिल्यावर काम बंद झाले की कमाई इथे दिसेल.')}
        </EmptyState>
      ) : (
        <section className="earn-panel" aria-labelledby="earn-title">
          <div className="panel-heading">
            <h2 id="earn-title">{period === 'week' ? t('Earnings by week, last 12 weeks', 'पिछले 12 सप्ताह की साप्ताहिक कमाई', 'मागील 12 आठवड्यांची आठवडावार कमाई') : t('Earnings by month, last 12 months', 'पिछले 12 महीनों की मासिक कमाई', 'मागील 12 महिन्यांची महिनावार कमाई')}</h2>
            <div className="row-actions">
              <button className="btn btn-quiet btn-small" aria-pressed={table} onClick={() => setTable((v) => !v)}>{table ? t('Show chart', 'चार्ट दिखाएँ', 'तक्ता दाखवा') : t('Show as table', 'तालिका में दिखाएँ', 'सारणीत दाखवा')}</button>
              <button className="btn btn-outline btn-small" disabled={exporting} onClick={() => void exportCsv()}><Icon name="Download" size={14} /> {t('Export CSV', 'CSV निर्यात', 'CSV निर्यात')}</button>
            </div>
          </div>
          {table ? (
            <div className="table-scroll">
              <table className="bill-table">
                <thead><tr><th scope="col">{period === 'week' ? t('Week starting', 'सप्ताह आरंभ', 'आठवडा सुरू') : t('Month', 'महीना', 'महिना')}</th><th scope="col">{t('Jobs', 'काम', 'कामे')}</th><th scope="col">{t('Cash', 'नकद', 'रोख')}</th><th scope="col">{t('Online', 'ऑनलाइन', 'ऑनलाइन')}</th><th scope="col">{t('Total', 'कुल', 'एकूण')}</th></tr></thead>
                <tbody>{data.buckets.map((b) => <tr key={b.start}><th scope="row">{bucketLabel(b.start, period, locale)}</th><td>{b.jobs}</td><td>{rupees(b.cashPaise)}</td><td>{rupees(b.onlinePaise)}</td><td>{rupees(b.totalPaise)}</td></tr>)}</tbody>
              </table>
            </div>
          ) : (
            <figure className="earn-chart">
              <div className="earn-plot" role="img" aria-label={t(
                `Column chart. ${rupees(data.current.totalPaise)} ${unit}; highest ${rupees(Math.max(...data.buckets.map((b) => b.totalPaise)))}. Use “Show as table” for every value.`,
                `कॉलम चार्ट। ${unit} ${rupees(data.current.totalPaise)}; सबसे अधिक ${rupees(Math.max(...data.buckets.map((b) => b.totalPaise)))}। हर राशि के लिए “तालिका में दिखाएँ” चुनें।`,
                `स्तंभ तक्ता. ${unit} ${rupees(data.current.totalPaise)}; सर्वाधिक ${rupees(Math.max(...data.buckets.map((b) => b.totalPaise)))}. प्रत्येक रकमेसाठी “सारणीत दाखवा” निवडा.`,
              )}>
                <div className="earn-axis" aria-hidden="true">{[top, top / 2, 0].map((v) => <span key={v}>{compact(v)}</span>)}</div>
                <div className="earn-bars" onMouseLeave={() => setHover(null)}>
                  {data.buckets.map((b, i) => (
                    <div key={b.start} className={hover === i ? 'earn-slot hover' : 'earn-slot'} onMouseEnter={() => setHover(i)}>
                      {i === last && b.totalPaise > 0 && <span className="earn-value" style={{ bottom: `calc(${(b.totalPaise / top) * 100}% + 4px)` }}>{compact(b.totalPaise)}</span>}
                      <span className="earn-bar" style={{ height: `${(b.totalPaise / top) * 100}%` }} />
                    </div>
                  ))}
                  {shown && hover !== null && (
                    <div className="earn-tip" style={{ left: `${((hover + 0.5) / data.buckets.length) * 100}%` }} aria-hidden="true">
                      <strong>{bucketLabel(shown.start, period, locale)}</strong>
                      <span>{rupees(shown.totalPaise)} · {t(`${shown.jobs} jobs`, `${shown.jobs} काम`, `${shown.jobs} कामे`)}</span>
                      <span className="fine-print">{t('Cash', 'नकद', 'रोख')} {rupees(shown.cashPaise)} · {t('Online', 'ऑनलाइन', 'ऑनलाइन')} {rupees(shown.onlinePaise)}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="earn-labels" aria-hidden="true">
                {data.buckets.map((b, i) => <span key={b.start} className={i % 2 === last % 2 ? '' : 'earn-label-alt'}>{bucketLabel(b.start, period, locale)}</span>)}
              </div>
            </figure>
          )}
          <p className="fine-print">
            {t(
              'Closed jobs only: the visit charge and approved extra work, counted on the day the job closed (India time). Pending or declined extra work is not counted. The pilot charges no commission and moves no real money.',
              'केवल बंद काम: विज़िट शुल्क और स्वीकृत अतिरिक्त काम, काम बंद होने के दिन (भारत समय) गिना जाता है। लंबित या अस्वीकृत अतिरिक्त काम नहीं गिना जाता। पायलट में कोई कमीशन नहीं और असली पैसा नहीं चलता।',
              'फक्त बंद कामे: भेट शुल्क आणि मंजूर अतिरिक्त काम, काम बंद झाल्याच्या दिवशी (भारत वेळ) मोजले जाते. प्रलंबित किंवा नाकारलेले अतिरिक्त काम मोजले जात नाही. पायलटमध्ये कमिशन नाही आणि खरे पैसे फिरत नाहीत.',
            )}
            {data.disputedJobs > 0 && ' ' + t(`${data.disputedJobs} disputed jobs are not counted until support resolves them.`, `${data.disputedJobs} विवादित काम सहायता के निपटारे तक नहीं गिने जाते।`, `${data.disputedJobs} वादग्रस्त कामे सहाय्य निकाल देईपर्यंत मोजली जात नाहीत.`)}
          </p>
        </section>
      )}
      <PayoutsPanel />
    </>
  );
}

interface Payouts {
  owedPaise: number;
  owedJobs: number;
  paidOutPaise: number;
  cashPaise: number;
  simulatedPaise: number;
  payouts: { id: string; ref: string; status: 'Pending' | 'Paid' | 'Cancelled'; amountPaise: number; jobs: number; createdAt: string; decidedAt: string | null; reference: string | null }[];
}

/** What SkillSetu owes from online (test-mode) payments, and the payouts finance recorded. */
function PayoutsPanel() {
  const { api, t, locale } = useSession();
  const [data, setData] = useState<Payouts | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      setData(await api<Payouts>('/market/pro/payouts'));
    } catch (e) {
      setError(errorText(e));
    }
  }, [api]);
  useEffect(() => {
    void load();
  }, [load]);
  const payoutStatus = (s: string) => (s === 'Paid' ? t('Paid', 'भुगतान हुआ', 'पैसे दिले') : s === 'Pending' ? t('Being prepared', 'तैयार हो रहा है', 'तयार होत आहे') : t('Cancelled', 'रद्द', 'रद्द'));
  return (
    <section className="earn-panel u-mt-16" aria-labelledby="payout-title">
      <div className="panel-heading"><h2 id="payout-title">{t('Payouts', 'भुगतान (पेआउट)', 'पेआउट')}</h2></div>
      {error ? (
        <ErrorState title={t('Payouts could not load', 'पेआउट लोड नहीं हुए', 'पेआउट लोड झाले नाहीत')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load()}>{error}</ErrorState>
      ) : !data ? (
        <Skeleton lines={3} />
      ) : (
        <>
          <div className="stats-grid">
            <StatCard icon="Clock3" label={t('Owed to you', 'आपको देय', 'तुम्हाला देणे')} value={rupees(data.owedPaise)} note={t(`${data.owedJobs} jobs paid online`, `${data.owedJobs} काम ऑनलाइन भुगतान`, `${data.owedJobs} कामे ऑनलाइन दिलेली`)} />
            <StatCard icon="BadgeCheck" label={t('Paid out', 'भुगतान किया गया', 'दिलेले')} value={rupees(data.paidOutPaise)} note={t('Recorded by SkillSetu finance', 'SkillSetu फ़ाइनेंस ने दर्ज किया', 'SkillSetu फायनान्सने नोंदवले')} />
            <StatCard icon="Wallet" label={t('Cash you collected', 'आपके पास नकद', 'तुम्ही घेतलेली रोख')} value={rupees(data.cashPaise)} note={t('Already with you, not owed', 'पहले से आपके पास, देय नहीं', 'आधीच तुमच्याकडे, देणे नाही')} />
            <StatCard icon="Smartphone" label={t('Demo UPI', 'डेमो UPI', 'डेमो UPI')} value={rupees(data.simulatedPaise)} note={t('Nothing was collected', 'कुछ जमा नहीं हुआ', 'काहीही जमा झाले नाही')} />
          </div>
          {data.payouts.length === 0 ? (
            <p className="muted">{t('No payouts yet. When customers pay online, SkillSetu finance prepares a payout and records the transfer here.', 'अभी कोई पेआउट नहीं। ग्राहक ऑनलाइन भुगतान करें तो SkillSetu फ़ाइनेंस पेआउट तैयार कर यहाँ दर्ज करेगा।', 'अजून पेआउट नाहीत. ग्राहकांनी ऑनलाइन पैसे दिल्यावर SkillSetu फायनान्स पेआउट तयार करून इथे नोंदवेल.')}</p>
          ) : (
            <div className="table-scroll">
              <table className="bill-table">
                <thead><tr><th scope="col">{t('Payout', 'पेआउट', 'पेआउट')}</th><th scope="col">{t('Jobs', 'काम', 'कामे')}</th><th scope="col">{t('Status', 'स्थिति', 'स्थिती')}</th><th scope="col">{t('Amount', 'राशि', 'रक्कम')}</th></tr></thead>
                <tbody>
                  {data.payouts.map((p) => (
                    <tr key={p.id}>
                      <th scope="row">{p.ref}<br /><small className="muted">{day(p.decidedAt ?? p.createdAt, locale)}{p.reference ? ` · ${t('Ref', 'संदर्भ', 'संदर्भ')} ${p.reference}` : ''}</small></th>
                      <td>{p.jobs}</td>
                      <td><StatusBadge status={p.status === 'Paid' ? 'Closed' : p.status === 'Pending' ? 'Requested' : 'Cancelled'} label={payoutStatus(p.status)} lang={locale} /></td>
                      <td>{rupees(p.amountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="fine-print">{t(
            'Pilot: online payments run in Razorpay test mode and no real money moves. A payout here records a transfer made outside SkillSetu.',
            'पायलट: ऑनलाइन भुगतान Razorpay टेस्ट मोड में है और असली पैसा नहीं चलता। यहाँ का पेआउट SkillSetu के बाहर किए गए ट्रांसफ़र का रिकॉर्ड है।',
            'पायलट: ऑनलाइन पेमेंट Razorpay टेस्ट मोडमध्ये आहे आणि खरे पैसे फिरत नाहीत. इथला पेआउट SkillSetu बाहेर केलेल्या ट्रान्सफरची नोंद आहे.',
          )}</p>
        </>
      )}
    </section>
  );
}

const statusLabel = (s: string, t: (en: string, hi: string, mr: string) => string) =>
  s === 'Closed' ? t('Closed', 'बंद', 'बंद') : s === 'PaymentDue' ? t('Payment due', 'भुगतान बाकी', 'पैसे बाकी') : s === 'Completed' ? t('Waiting for confirmation', 'पुष्टि की प्रतीक्षा', 'पुष्टीची प्रतीक्षा') : s === 'Disputed' ? t('In dispute', 'विवाद में', 'वादात') : t('Cancelled', 'रद्द', 'रद्द');

export function JobHistory() {
  const { api, t, locale } = useSession();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [meta, setMeta] = useState<Omit<History, 'jobs'> | null>(null);
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const load = useCallback(async (page: number) => {
    setError('');
    if (page > 1) setLoadingMore(true);
    try {
      const h = await api<History>(`/market/pro/history?page=${page}&size=20`);
      setJobs((list) => (page === 1 ? h.jobs : [...(list ?? []), ...h.jobs]));
      setMeta({ page: h.page, more: h.more, reviews: h.reviews });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoadingMore(false);
    }
  }, [api]);
  useEffect(() => {
    void load(1);
  }, [load]);
  if (error && !jobs) return <ErrorState title={t('Job history could not load', 'काम का इतिहास लोड नहीं हुआ', 'कामांचा इतिहास लोड झाला नाही')} retryLabel={t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')} onRetry={() => void load(1)}>{error}</ErrorState>;
  if (!jobs || !meta) return <Skeleton lines={6} />;
  if (!jobs.length)
    return (
      <EmptyState icon="History" title={t('No finished jobs yet', 'अभी कोई पूरा काम नहीं', 'अजून पूर्ण कामे नाहीत')} action={<Link className="btn btn-outline" href={`/${locale}/pro/jobs`}>{t('Open my jobs', 'मेरे काम खोलें', 'माझी कामे उघडा')}</Link>}>
        {t('Finished, closed and cancelled jobs appear here with the reviews customers left.', 'पूरे, बंद और रद्द काम ग्राहकों की समीक्षाओं के साथ यहाँ दिखेंगे।', 'पूर्ण, बंद आणि रद्द कामे ग्राहकांच्या अभिप्रायांसह इथे दिसतील.')}
      </EmptyState>
    );
  return (
    <>
      <p className="muted">
        {meta.reviews.count
          ? t(`${meta.reviews.count} published reviews, average ${meta.reviews.average} out of 5.`, `${meta.reviews.count} प्रकाशित समीक्षाएँ, औसत 5 में से ${meta.reviews.average}।`, `${meta.reviews.count} प्रकाशित अभिप्राय, सरासरी 5 पैकी ${meta.reviews.average}.`)
          : t('No published reviews yet.', 'अभी कोई प्रकाशित समीक्षा नहीं।', 'अजून प्रकाशित अभिप्राय नाहीत.')}{' '}
        {t('A review appears after you rate the customer, or 48 hours after it was written.', 'समीक्षा ग्राहक को रेटिंग देने के बाद, या लिखे जाने के 48 घंटे बाद दिखती है।', 'ग्राहकाला रेटिंग दिल्यावर, किंवा लिहिल्यानंतर 48 तासांनी अभिप्राय दिसतो.')}
      </p>
      <div className="booking-list">
        {jobs.map((j) => (
          <article className="booking-card u-items-start" key={j.id}>
            <div className="booking-icon"><Icon name="History" size={21} /></div>
            <div className="booking-main">
              <div className="booking-title-row"><h3>{serviceName(j, locale)}</h3><StatusBadge status={j.status} label={statusLabel(j.status, t)} lang={locale} /></div>
              <p className="booking-meta">{j.ref} · {j.localityName ?? '—'} · {day(j.finishedAt, locale)} · {paidBy(j.paymentMethod, t)}</p>
              {j.review ? (
                <p className="history-review">
                  <span className="sr-only">{t(`Rated ${j.review.rating} out of 5`, `5 में से ${j.review.rating} रेटिंग`, `5 पैकी ${j.review.rating} रेटिंग`)}</span>
                  <span aria-hidden="true">{'★'.repeat(j.review.rating)}{'☆'.repeat(5 - j.review.rating)}</span>
                  {j.review.comment && <> “{j.review.comment}”</>}
                </p>
              ) : (
                <p className="fine-print">{t('No published review for this job.', 'इस काम की कोई प्रकाशित समीक्षा नहीं।', 'या कामाचा प्रकाशित अभिप्राय नाही.')}</p>
              )}
            </div>
            <div className="booking-actions">
              <strong>{rupees(j.totalPaise)}</strong>
              {j.paymentMethod && ['Closed', 'Cancelled'].includes(j.status) && <ReceiptDownload bookingId={j.id} bookingRef={j.ref} />}
            </div>
          </article>
        ))}
      </div>
      {error && <div className="form-error" role="alert">{error} <button className="link-button" onClick={() => void load(meta.page + 1)}>{t('Try again', 'फिर कोशिश करें', 'पुन्हा प्रयत्न करा')}</button></div>}
      {meta.more && (
        <div className="row-actions u-mt-12">
          <button className="btn btn-outline" disabled={loadingMore} onClick={() => void load(meta.page + 1)}>{loadingMore ? t('Loading…', 'लोड हो रहा है…', 'लोड होत आहे…') : t('Show more', 'और दिखाएँ', 'आणखी दाखवा')}</button>
        </div>
      )}
    </>
  );
}
