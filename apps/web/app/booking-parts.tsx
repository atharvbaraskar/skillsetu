'use client';
import { Icon, StatusBadge } from '@skillsetu/ui/kit';
import { dateTime, rupees } from '@skillsetu/ui/api';

export interface BillItem { id: string; kind: string; label: string; quantity: number; unitPaise: number; approval: string }
export interface Booking {
  id: string;
  ref: string;
  status: string;
  trade: string;
  skills: string[];
  problem: string;
  address: string | null;
  localityName: string | null;
  mode: string;
  slotStart: string;
  estimatePaise: number;
  totalPaise: number;
  pendingItems: number;
  paymentStatus: string;
  paymentMethod: string | null;
  matchScore: number | null;
  note: string | null;
  createdAt: string;
  professional: { id: string; name: string };
  customer: { name: string };
  items: BillItem[];
  review: { rating: number; comment: string } | null;
  events: { event: string; at: string; note: string | null }[];
  startCode?: string;
  /** Simulated trip progress (no GPS): stage tapped by the professional, travel estimated from area distance. */
  trip?: { stage: 'OnTheWay' | 'Arrived' | null; updatedAt: string | null; travelMinutes: number | null; etaAt: string | null; distanceKm: number | null };
}
const tradeNameList: [string, string][] = Object.entries({
  electrician: 'Electrical work', plumber: 'Plumbing', carpenter: 'Carpentry', painter: 'Painting',
  'ac-technician': 'AC servicing', 'appliance-technician': 'Appliance repair', mechanic: 'Vehicle repair', mason: 'Masonry',
});
export const tradeName = (slug: string) => new Map(tradeNameList).get(slug) ?? slug;
const stages = ['Requested', 'Accepted', 'InProgress', 'Completed', 'Closed'];
const stageLabel = new Map([['Requested', 'Requested'], ['Accepted', 'Accepted'], ['InProgress', 'Work started'], ['Completed', 'Work done'], ['Closed', 'Paid & closed']]);

export function Timeline({ status }: { status: string }) {
  if (['Declined', 'Cancelled', 'Disputed'].includes(status)) return <div className="timeline"><span className="now"><i />{status === 'Disputed' ? 'Under dispute review' : status}</span></div>;
  const at = stages.indexOf(status);
  return (
    <div className="timeline" aria-label="Booking progress">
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
  return (
    <table className="bill-table">
      <thead>
        <tr><th>ITEM</th><th>QTY</th><th>STATUS</th><th>AMOUNT</th></tr>
      </thead>
      <tbody>
        {booking.items.map((i) => (
          <tr key={i.id}>
            <td>{i.label}<br /><small className="muted">{i.kind === 'visit' ? 'Agreed at booking' : i.kind === 'labour' ? 'Extra labour' : 'Parts / material'}</small></td>
            <td>{i.quantity} × {rupees(i.unitPaise)}</td>
            <td>
              {i.approval === 'Pending' && onDecide ? (
                <span className="row-actions">
                  <button className="btn btn-primary btn-small" onClick={() => onDecide(i, 'Approved')}><Icon name="Check" size={13} /> Approve</button>
                  <button className="btn btn-quiet btn-small" onClick={() => onDecide(i, 'Declined')}>Decline</button>
                </span>
              ) : (
                <StatusBadge status={i.approval === 'Included' ? 'Accepted' : i.approval === 'Pending' ? 'Requested' : i.approval === 'Approved' ? 'Accepted' : 'Declined'} label={i.approval === 'Pending' ? 'Waiting for customer' : i.approval} />
              )}
            </td>
            <td style={i.approval === 'Declined' ? { textDecoration: 'line-through', color: '#9aa7a0' } : undefined}>{rupees(i.quantity * i.unitPaise)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr><td colSpan={3}>Total {booking.paymentStatus === 'Paid' ? `(paid${booking.paymentMethod === 'upi-simulated' ? ', simulated UPI' : ', cash'})` : 'payable after the job'}</td><td>{rupees(booking.totalPaise)}</td></tr>
      </tfoot>
    </table>
  );
}

export function BookingMeta({ booking, who }: { booking: Booking; who: 'customer' | 'professional' }) {
  return (
    <>
      <p>
        {tradeName(booking.trade)} <span>·</span> {who === 'customer' ? `Professional: ${booking.professional.name}` : `Customer: ${booking.customer.name}`}
      </p>
      <div className="booking-meta">
        <span><Icon name="CalendarDays" size={14} />{booking.mode === 'now' ? 'ASAP · ' : ''}{dateTime(booking.slotStart)}</span>
        <span><Icon name="MapPin" size={14} />{booking.address ?? booking.localityName ?? 'Pune'}{booking.address && booking.localityName ? `, ${booking.localityName}` : ''}</span>
        <span><Icon name="ClipboardList" size={14} />{booking.ref}</span>
        {booking.matchScore !== null && <span><Icon name="Gauge" size={14} />Match {booking.matchScore}/100</span>}
      </div>
    </>
  );
}
