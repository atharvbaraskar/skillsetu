import express from 'express';
import type { Request } from 'express';
import type pg from 'pg';
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { rolesWith } from './permissions.ts';
import { OnboardingError as ApiError } from './onboarding.ts';

// PDF receipts (Phase G). A receipt is numbered once (SSR-YYYY-NNNNNN) when it is first asked for,
// with an immutable snapshot of the approved bill lines, the platform fee and the payment. Only the
// booking's customer and professional, and finance, support or super admin staff, can download it.
// It is a receipt, not a tax invoice: SkillSetu is an academic project and is not GST-registered.

type Actor = { id: string; role: string; display_name: string };
const fail = (status: number, reason: string): never => {
  throw new ApiError(status, reason);
};
const uuid = z.uuid();
const STAFF = rolesWith('receipts.read');
const TZ = 'Asia/Kolkata';
const font = (name: string) => fileURLToPath(new URL(`../assets/fonts/${name}.ttf`, import.meta.url));

export interface ReceiptSnapshot {
  number: string;
  issuedAt: string;
  purpose: 'bill' | 'cancel_charge';
  /**
   * slotStart is the booked time; completedAt is when the professional marked the work done (receipts
   * issued before 20 Dec 2026 lack it and mode, and show closedAt instead).
   */
  booking: { ref: string; trade: string; tradeName?: string; service: string | null; locality: string | null; slotStart: string; closedAt: string | null; completedAt?: string | null; mode?: string; requestedAt?: string };
  customer: string;
  professional: string;
  lines: { label: string; kind: string; quantity: number; unitPaise: number; amountPaise: number }[];
  feePaise: number;
  totalPaise: number;
  payment: { method: 'cash' | 'razorpay' | 'upi-simulated'; reference: string | null; paidAt: string | null };
}

const money = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);
const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '—');
const METHOD = new Map([
  ['cash', 'Cash, paid to the professional'],
  ['razorpay', 'Online through Razorpay TEST MODE (no real money moved)'],
  ['upi-simulated', 'Demo UPI button (simulated, no money moved)'],
]);

/** Splits text into Latin and Devanagari runs, so each run gets a font that has its letters. */
function runs(text: string) {
  const out: string[] = [];
  let run = '';
  let deva: boolean | null = null;
  for (const ch of text) {
    // Whitespace stays with the run it follows; any other character decides the script.
    const d: boolean | null = /\s/.test(ch) ? deva : isDevanagari(ch);
    if (run && d !== deva) {
      out.push(run);
      run = '';
    }
    deva = d;
    run += ch;
  }
  if (run) out.push(run);
  return out;
}
const isDevanagari = (ch: string) => {
  const c = ch.codePointAt(0) ?? 0;
  return (c >= 0x0900 && c <= 0x097f) || (c >= 0x1cd0 && c <= 0x1cff) || (c >= 0xa8e0 && c <= 0xa8ff);
};
const devanagari = (s: string) => /[\u0900-\u097F]/u.test(s);

/** Renders the receipt as a PDF (A4). Mixed English, Hindi and Marathi text is supported. */
export function receiptPdf(r: ReceiptSnapshot): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `SkillSetu receipt ${r.number}`, Author: 'SkillSetu (academic pilot)' } });
  doc.registerFont('latin', font('NotoSans-Regular'));
  doc.registerFont('latin-bold', font('NotoSans-Bold'));
  doc.registerFont('deva', font('NotoSansDevanagari-Regular'));
  doc.registerFont('deva-bold', font('NotoSansDevanagari-Bold'));
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
  const write = (text: string, x: number, y: number, opts: { width?: number; bold?: boolean; size?: number; align?: 'left' | 'right'; color?: string } = {}) => {
    doc.fontSize(opts.size ?? 10).fillColor(opts.color ?? '#172b2a');
    const parts = runs(text);
    parts.forEach((part, i) => {
      doc.font((devanagari(part) ? 'deva' : 'latin') + (opts.bold ? '-bold' : ''));
      const o = { width: opts.width, align: opts.align, continued: i < parts.length - 1, lineBreak: opts.width !== undefined };
      if (i === 0) doc.text(part, x, y, o);
      else doc.text(part, o);
    });
  };
  const L = 50, R = 545, W = R - L;

  write('SkillSetu', L, 50, { bold: true, size: 22, color: '#0f766e' });
  write('Payment receipt', L, 80, { size: 13 });
  write(`Receipt ${r.number}`, L, 50, { width: W, align: 'right', bold: true });
  write(`Issued ${when(r.issuedAt)}`, L, 66, { width: W, align: 'right', size: 9, color: '#566864' });

  const online = r.payment.method !== 'cash';
  doc.roundedRect(L, 108, W, online ? 34 : 22, 6).fill('#fff7e6');
  write(online ? 'Academic pilot. Online payments use Razorpay TEST MODE or a demo button: no real money moved.' : 'Academic pilot. Paid in cash directly to the professional.', L + 10, 114, { width: W - 20, size: 9, color: '#7a5612' });

  let y = online ? 158 : 146;
  const detail = (k: string, v: string) => {
    write(k, L, y, { size: 9, color: '#566864' });
    write(v, L + 120, y, { width: W - 120, size: 10 });
    y += 17;
  };
  detail('Booking', r.booking.ref);
  // Receipts issued before tradeName existed keep their frozen snapshot and show the trade slug.
  const tradeLabel = r.booking.tradeName ?? r.booking.trade;
  detail('Service', r.booking.service ? `${r.booking.service} (${tradeLabel})` : tradeLabel);
  detail('Area', r.booking.locality ?? '—');
  // The booked time and the real work time are separate lines: a professional may come earlier
  // than booked if the customer agrees and gives the start code at the door.
  // "As soon as possible" shows when the customer asked (its slot is only rounded up to a quarter hour).
  detail('Booked for', r.booking.mode === 'now' ? `As soon as possible (requested ${when(r.booking.requestedAt ?? r.booking.slotStart)})` : when(r.booking.slotStart));
  if (r.purpose === 'bill') detail('Work completed', when(r.booking.completedAt ?? r.booking.closedAt));
  detail('Professional', r.professional);
  detail('Customer', r.customer);

  y += 10;
  const cols = { item: L, qty: L + 290, unit: L + 340, amount: L + 420 };
  doc.rect(L, y, W, 22).fill('#eff4ec');
  write('Item', cols.item + 8, y + 6, { bold: true, size: 9 });
  write('Qty', cols.qty, y + 6, { bold: true, size: 9, width: 40, align: 'right' });
  write('Unit price', cols.unit, y + 6, { bold: true, size: 9, width: 70, align: 'right' });
  write('Amount', cols.amount, y + 6, { bold: true, size: 9, width: R - cols.amount - 8, align: 'right' });
  y += 28;
  const row = (label: string, qty: string, unit: string, amount: string, bold = false) => {
    const h = Math.max(16, doc.font('latin').fontSize(10).heightOfString(label, { width: 270 }));
    write(label, cols.item + 8, y, { width: 270, bold });
    write(qty, cols.qty, y, { width: 40, align: 'right', bold });
    write(unit, cols.unit, y, { width: 70, align: 'right', bold });
    write(amount, cols.amount, y, { width: R - cols.amount - 8, align: 'right', bold });
    y += h + 6;
  };
  for (const l of r.lines) row(l.label, String(l.quantity), money(l.unitPaise), money(l.amountPaise));
  row(r.feePaise > 0 ? 'SkillSetu platform fee' : 'SkillSetu platform fee (none in the pilot)', '', '', money(r.feePaise));
  doc.moveTo(L, y).lineTo(R, y).strokeColor('#d7e1da').stroke();
  y += 8;
  row('Total paid', '', '', money(r.totalPaise), true);

  y += 14;
  detail('Paid by', METHOD.get(r.payment.method) ?? r.payment.method);
  if (r.payment.reference) detail('Payment reference', r.payment.reference);
  detail('Paid on', when(r.payment.paidAt));

  y += 16;
  write(
    'This is a payment receipt, not a tax invoice. SkillSetu is an academic project and is not registered for GST. Only bill lines you approved are listed; declined extra work is never charged.',
    L, y, { width: W, size: 8.5, color: '#566864' },
  );
  doc.end();
  return done;
}

export function receipts({ pool, actor }: { pool: pg.Pool; actor: (req: Request) => Promise<Actor> }) {
  const router = express.Router();

  /** Creates the receipt the first time (numbered, snapshot kept) and returns it. */
  async function ensure(id: string, a: Actor): Promise<ReceiptSnapshot> {
    const { rows: [b] } = await pool.query(
      `SELECT b.id,b.ref,b.status,b.trade,b.mode,b.created_at,b.slot_start,b.completed_at,b.closed_at,b.updated_at,b.payment_status,b.payment_method,b.cancel_charge_paise,b.platform_fee_paise,
         b.customer,b.professional,ca.display_name AS customer_name,pa.display_name AS professional_name,l.name AS locality_name,s.name_en AS service_name,sc.name AS trade_name,
         (SELECT row_to_json(p) FROM (SELECT payment_id,paid_at FROM marketplace.payments WHERE booking=b.id AND status='Paid' ORDER BY paid_at DESC LIMIT 1) p) AS online
       FROM marketplace.bookings b JOIN identity_v3.accounts ca ON ca.id=b.customer JOIN identity_v3.accounts pa ON pa.id=b.professional
       LEFT JOIN marketplace.localities l ON l.slug=b.locality LEFT JOIN marketplace.services s ON s.slug=b.service
       LEFT JOIN identity_v3.service_categories sc ON sc.slug=b.trade
       WHERE b.id=$1`,
      [id],
    );
    const allowed = b && (b.customer === a.id || b.professional === a.id || STAFF.includes(a.role));
    if (!allowed) return fail(404, 'not_found');
    const paidBill = b.status === 'Closed' && b.payment_status === 'Paid';
    const paidCharge = b.status === 'Cancelled' && b.payment_status === 'Paid' && (b.cancel_charge_paise ?? 0) > 0;
    if (!paidBill && !paidCharge) return fail(409, 'no_receipt');
    const existing = await pool.query('SELECT snapshot FROM marketplace.receipts WHERE booking=$1', [id]);
    if (existing.rowCount) return existing.rows[0].snapshot as ReceiptSnapshot;
    const { rows: items } = await pool.query(
      "SELECT label,kind,quantity,unit_paise FROM marketplace.bill_items WHERE booking=$1 AND approval IN ('Included','Approved') ORDER BY created_at",
      [id],
    );
    const lines = paidBill
      ? items.map((i) => ({ label: i.label as string, kind: i.kind as string, quantity: i.quantity as number, unitPaise: i.unit_paise as number, amountPaise: i.quantity * i.unit_paise }))
      : [{ label: 'Visit charge after a late cancellation', kind: 'visit', quantity: 1, unitPaise: b.cancel_charge_paise, amountPaise: b.cancel_charge_paise }];
    const feePaise = paidBill ? (b.platform_fee_paise as number) : 0;
    const { rows: [n] } = await pool.query(
      "SELECT 'SSR-' || to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY') || '-' || lpad(nextval('marketplace.receipt_seq')::text,6,'0') AS number, now() AS issued_at",
    );
    const snapshot: ReceiptSnapshot = {
      number: n.number,
      issuedAt: new Date(n.issued_at).toISOString(),
      purpose: paidBill ? 'bill' : 'cancel_charge',
      booking: { ref: b.ref, trade: b.trade, tradeName: b.trade_name ?? undefined, service: b.service_name ?? null, locality: b.locality_name ?? null, slotStart: new Date(b.slot_start).toISOString(), closedAt: b.closed_at ? new Date(b.closed_at).toISOString() : null, completedAt: b.completed_at ? new Date(b.completed_at).toISOString() : null, mode: b.mode, requestedAt: new Date(b.created_at).toISOString() },
      customer: b.customer_name,
      professional: b.professional_name,
      lines,
      feePaise,
      totalPaise: lines.reduce((s, l) => s + l.amountPaise, 0) + feePaise,
      payment: {
        method: b.payment_method,
        reference: b.payment_method === 'razorpay' ? (b.online?.payment_id ?? null) : null,
        paidAt: b.payment_method === 'razorpay' && b.online?.paid_at ? new Date(b.online.paid_at).toISOString() : b.closed_at ? new Date(b.closed_at).toISOString() : new Date(b.updated_at).toISOString(),
      },
    };
    // Two simultaneous first requests: the first insert wins and both return the stored snapshot.
    await pool.query('INSERT INTO marketplace.receipts(booking,number,snapshot) VALUES($1,$2,$3) ON CONFLICT (booking) DO NOTHING', [id, snapshot.number, snapshot]);
    return (await pool.query('SELECT snapshot FROM marketplace.receipts WHERE booking=$1', [id])).rows[0].snapshot as ReceiptSnapshot;
  }

  router.get('/bookings/:id/receipt', async (req, res) => {
    res.json(await ensure(uuid.parse(req.params.id), await actor(req)));
  });
  router.get('/bookings/:id/receipt.pdf', async (req, res) => {
    const r = await ensure(uuid.parse(req.params.id), await actor(req));
    const pdf = await receiptPdf(r);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${r.number}.pdf"`, 'Content-Length': String(pdf.length) });
    res.send(pdf);
  });
  return router;
}
