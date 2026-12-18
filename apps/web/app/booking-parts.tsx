'use client';
import { Icon, StatusBadge } from '@skillsetu/ui/kit';
import { rupees, when } from '@skillsetu/ui/format';
import { useSession } from './session';
import { trades as tradeContent, localized } from '../content/catalog';

export interface BillItem { id: string; kind: string; label: string; quantity: number; unitPaise: number; approval: string }
export interface Booking {
  id: string;
  ref: string;
  status: string;
  trade: string;
  skills: string[];
  problem: string;
  address: string | null;
  locality: string | null;
  localityName: string | null;
  mode: string;
  slotStart: string;
  estimatePaise: number;
  totalPaise: number;
  /** SkillSetu's own fee, fixed when the booking was made (zero in the pilot). */
  platformFeePaise?: number;
  pendingItems: number;
  paymentStatus: string;
  paymentMethod: string | null;
  matchScore: number | null;
  note: string | null;
  createdAt: string;
  /** null while a best-match booking is still looking for a professional. */
  professional: { id: string; name: string } | null;
  dispatch: 'chosen' | 'best_match';
  service: string | null;
  offer: { expiresAt: string | null; made: number } | null;
  customer: { name: string };
  items: BillItem[];
  review: { rating: number; comment: string; tags: string[]; editableUntil: string | null } | null;
  /** Customer only: what cancelling costs now (§7.4). */
  cancelTerms: { charge: number; why: 'before_acceptance' | 'before_on_the_way' | 'professional_late' | 'after_on_the_way' } | null;
  late: boolean;
  noShow: boolean;
  cancelChargePaise: number | null;
  completedAt: string | null;
  confirmBy: string | null;
  cashReportedAt: string | null;
  rework: { status: 'Open' | 'Accepted' | 'Declined' | 'Done'; note: string; response: string | null; createdAt: string } | null;
  reworkUntil: string | null;
  customerRated?: boolean;
  absentAt?: string | null;
  absentCancelAt?: string | null;
  events: { event: string; at: string; note: string | null }[];
  startCode?: string;
  /** Simulated trip progress (no GPS): stage tapped by the professional, travel estimated from area distance. */
  trip?: { stage: 'OnTheWay' | 'Arrived' | null; updatedAt: string | null; travelMinutes: number | null; etaAt: string | null; distanceKm: number | null };
}
/** The trade's name in the reader's language, from the shared catalogue. */
export function useTradeName() {
  const { locale } = useSession();
  return (slug: string) => {
    const known = tradeContent.find((x) => x.slug === slug);
    return known ? localized(known.name, locale) : slug;
  };
}
const stages = ['Requested', 'Accepted', 'InProgress', 'Completed', 'Closed'] as const;

export function Timeline({ status }: { status: string }) {
  const { t, locale } = useSession();
  const stageLabel = new Map<string, string>(Object.entries({
    Requested: t('Requested', 'अनुरोध भेजा', 'विनंती पाठवली'),
    Accepted: t('Accepted', 'स्वीकार हुआ', 'स्वीकारले'),
    InProgress: t('Work started', 'काम शुरू', 'काम सुरू'),
    Completed: t('Work done', 'काम पूरा', 'काम पूर्ण'),
    Closed: t('Paid & closed', 'भुगतान हुआ, बंद', 'पैसे दिले, बंद'),
  }));
  if (['Declined', 'Cancelled', 'Disputed', 'Unassigned'].includes(status))
    return <div className="timeline"><span className="now"><i />{status === 'Disputed' ? t('Under dispute review', 'विवाद की समीक्षा जारी', 'वादाची तपासणी सुरू') : <StatusBadge status={status} lang={locale} />}</span></div>;
  const at = stages.indexOf((status === 'PaymentDue' ? 'Completed' : status) as (typeof stages)[number]);
  return (
    <div className="timeline" aria-label={t('Booking progress', 'बुकिंग की प्रगति', 'बुकिंगची प्रगती')}>
      {stages.map((s, i) => (
        <span key={s} className={i < at ? 'done' : i === at ? (s === 'Closed' ? 'done' : 'now') : ''}>
          <i />
          {stageLabel.get(s)}
        </span>
      ))}
    </div>
  );
}

export function BillTable({ booking, onDecide }: { booking: Booking; onDecide?: (item: BillItem, decision: 'Approved' | 'Declined') => void }) {
  const { t, locale } = useSession();
  const kind = (k: string) =>
    k === 'visit' ? t('Visit charge, agreed at booking', 'विज़िट शुल्क, बुकिंग पर तय', 'भेट शुल्क, बुकिंगवेळी ठरले')
      : k === 'labour' ? t('Extra labour', 'अतिरिक्त मज़दूरी', 'अतिरिक्त मजुरी')
        : t('Parts / material', 'पुर्ज़े / सामग्री', 'सुटे भाग / साहित्य');
  const paid = booking.paymentStatus === 'Paid';
  return (
    <table className="bill-table">
      <thead>
        <tr><th>{t('ITEM', 'मद', 'तपशील')}</th><th>{t('QTY', 'मात्रा', 'संख्या')}</th><th>{t('STATUS', 'स्थिति', 'स्थिती')}</th><th>{t('AMOUNT', 'राशि', 'रक्कम')}</th></tr>
      </thead>
      <tbody>
        {booking.items.map((i) => (
          <tr key={i.id}>
            <td>{i.label}<br /><small className="muted">{kind(i.kind)}</small></td>
            <td>{i.quantity} × {rupees(i.unitPaise)}</td>
            <td>
              {i.approval === 'Pending' && onDecide ? (
                <span className="row-actions">
                  <button className="btn btn-primary btn-small" onClick={() => onDecide(i, 'Approved')}><Icon name="Check" size={13} /> {t('Approve', 'मंज़ूर करें', 'मंजूर करा')}</button>
                  <button className="btn btn-quiet btn-small" onClick={() => onDecide(i, 'Declined')}>{t('Decline', 'अस्वीकार करें', 'नाकारा')}</button>
                </span>
              ) : (
                <StatusBadge status={i.approval} lang={locale} />
              )}
            </td>
            <td className={i.approval === 'Declined' ? 'bill-declined' : undefined}>{rupees(i.quantity * i.unitPaise)}</td>
          </tr>
        ))}
        {(booking.platformFeePaise ?? 0) > 0 && booking.status !== 'Cancelled' && (
          <tr>
            <td>{t('SkillSetu platform fee', 'SkillSetu प्लेटफ़ॉर्म शुल्क', 'SkillSetu प्लॅटफॉर्म शुल्क')}<br /><small className="muted">{t('Fixed when you booked', 'बुकिंग के समय तय', 'बुकिंगवेळी ठरले')}</small></td>
            <td>1</td>
            <td />
            <td>{rupees(booking.platformFeePaise ?? 0)}</td>
          </tr>
        )}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3}>
            {paid
              ? booking.paymentMethod === 'upi-simulated'
                ? t('Total (paid, simulated UPI: no money moved)', 'कुल (भुगतान हुआ, नकली UPI: कोई पैसा नहीं गया)', 'एकूण (पैसे दिले, नकली UPI: पैसे गेले नाहीत)')
                : booking.paymentMethod === 'razorpay'
                  ? t('Total (paid online, Razorpay test mode: no real money moved)', 'कुल (ऑनलाइन भुगतान, Razorpay टेस्ट मोड: असली पैसा नहीं गया)', 'एकूण (ऑनलाइन दिले, Razorpay टेस्ट मोड: खरे पैसे गेले नाहीत)')
                  : t('Total (paid in cash)', 'कुल (नकद भुगतान)', 'एकूण (रोख दिले)')
              : t('Total, payable after the job', 'कुल, काम के बाद देय', 'एकूण, कामानंतर द्यायचे')}
          </td>
          <td>{rupees(booking.totalPaise)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

export function BookingMeta({ booking, who }: { booking: Booking; who: 'customer' | 'professional' }) {
  const { t, locale } = useSession();
  const tradeName = useTradeName();
  return (
    <>
      <p>
        {tradeName(booking.trade)} <span>·</span>{' '}
        {who === 'professional'
          ? `${t('Customer', 'ग्राहक', 'ग्राहक')}: ${booking.customer.name}`
          : booking.professional
            ? `${t('Professional', 'पेशेवर', 'व्यावसायिक')}: ${booking.professional.name}`
            : booking.status === 'Requested'
              ? t(`Finding a professional · asked ${booking.offer?.made ?? 1} so far`, `पेशेवर खोज रहे हैं · अब तक ${booking.offer?.made ?? 1} से पूछा`, `व्यावसायिक शोधत आहोत · आतापर्यंत ${booking.offer?.made ?? 1} जणांना विचारले`)
              : t('No professional yet', 'अभी कोई पेशेवर नहीं', 'अद्याप व्यावसायिक नाही')}
      </p>
      <div className="booking-meta">
        <span><Icon name="CalendarDays" size={14} />{booking.mode === 'now' ? `${t('As soon as possible', 'जितनी जल्दी हो सके', 'शक्य तितक्या लवकर')} · ` : ''}{when(booking.slotStart, locale)}</span>
        <span><Icon name="MapPin" size={14} />{booking.address ?? booking.localityName ?? t('Pune', 'पुणे', 'पुणे')}{booking.address && booking.localityName ? `, ${booking.localityName}` : ''}</span>
        <span><Icon name="ClipboardList" size={14} />{booking.ref}</span>
        {booking.matchScore !== null && <span><Icon name="Gauge" size={14} />{t('Match', 'मेल', 'जुळणी')} {booking.matchScore}/100</span>}
      </div>
    </>
  );
}
