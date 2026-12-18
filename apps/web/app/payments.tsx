'use client';
import { useEffect, useState } from 'react';
import { Icon, useToast } from '@skillsetu/ui/kit';
import { ApiError, downloadFile, errorText } from '@skillsetu/ui/api';
import { useSession } from './session';
import type { Booking } from './booking-parts';

// Phase G: payments. The server makes the Razorpay order and decides the amount; Checkout only
// collects the payment; the server checks the signature and the payment itself before the booking
// is closed. The browser is never trusted to say a payment succeeded. Test mode only.
export interface PaymentConfig {
  online: { provider: 'razorpay'; mode: 'test'; keyId: string } | null;
  simulatedUpi: boolean;
  cash: boolean;
}

let cached: Promise<PaymentConfig> | null = null;
export function usePaymentConfig() {
  const { api } = useSession();
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  useEffect(() => {
    cached ??= api<PaymentConfig>('/market/payments/config').catch((e: unknown) => {
      cached = null;
      throw e;
    });
    let live = true;
    // Until the server answers, offer cash only: never a demo button that may be retired.
    cached.then((c) => live && setConfig(c), () => live && setConfig({ online: null, simulatedUpi: false, cash: true }));
    return () => {
      live = false;
    };
  }, [api]);
  return config;
}

interface RazorpayResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}
interface RazorpayCheckout {
  open(): void;
  on(event: 'payment.failed', handler: (r: { error?: { description?: string } }) => void): void;
}
type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayCheckout;
declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const CHECKOUT = 'https://checkout.razorpay.com/v1/checkout.js';
let loading: Promise<RazorpayConstructor> | null = null;
/** Loads Razorpay Checkout only when someone chooses to pay online. */
function loadCheckout() {
  loading ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    if (window.Razorpay) return resolve(window.Razorpay);
    const script = document.createElement('script');
    script.src = CHECKOUT;
    script.async = true;
    script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new ApiError(0, 'payment_provider_unavailable')));
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new ApiError(0, 'payment_provider_unavailable'));
    };
    document.head.append(script);
  });
  return loading;
}

interface Order {
  orderId: string;
  amountPaise: number;
  currency: 'INR';
  keyId: string;
  mode: 'test';
  bookingRef: string;
  purpose: 'bill' | 'cancel_charge';
}

export function PayOnlineButton({ booking, onSettled }: { booking: Booking; onSettled: () => void }) {
  const { api, t } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function pay() {
    setBusy(true);
    try {
      const [Razorpay, order] = await Promise.all([loadCheckout(), api<Order>(`/market/bookings/${booking.id}/pay/order`, { body: {} })]);
      const checkout = new Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: 'SkillSetu',
        description: `${order.bookingRef} · ${order.purpose === 'bill' ? 'Service bill' : 'Visit charge'} (test mode)`,
        // No prefill: the customer's phone and e-mail are not shared with the payment page.
        theme: { color: '#0f766e' },
        retry: { enabled: true },
        handler: async (r: RazorpayResponse) => {
          try {
            await api(`/market/bookings/${booking.id}/pay/verify`, { body: { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature } });
            toast(t('Payment confirmed (test mode, no real money moved).', 'भुगतान पक्का (टेस्ट मोड, असली पैसा नहीं गया)।', 'पेमेंट पक्के (टेस्ट मोड, खरे पैसे गेले नाहीत).'));
          } catch (e) {
            toast(errorText(e));
          } finally {
            setBusy(false);
            onSettled();
          }
        },
        modal: {
          ondismiss: () => {
            setBusy(false);
            toast(t('Payment not finished. Nothing was charged; you can try again.', 'भुगतान पूरा नहीं हुआ। कुछ नहीं कटा; फिर कोशिश करें।', 'पेमेंट पूर्ण झाले नाही. काहीही कापले नाही; पुन्हा प्रयत्न करा.'));
            onSettled();
          },
        },
      });
      checkout.on('payment.failed', () => toast(t('That payment attempt failed. Try again or choose another method.', 'यह भुगतान विफल रहा। फिर कोशिश करें या दूसरा तरीका चुनें।', 'हे पेमेंट अयशस्वी झाले. पुन्हा प्रयत्न करा किंवा दुसरी पद्धत निवडा.')));
      checkout.open();
    } catch (e) {
      setBusy(false);
      toast(errorText(e));
      onSettled();
    }
  }
  return (
    <button className="btn btn-primary btn-small" disabled={busy || booking.pendingItems > 0} aria-busy={busy} onClick={() => void pay()}>
      <Icon name="CreditCard" size={14} /> {busy ? t('Opening payment…', 'भुगतान खुल रहा है…', 'पेमेंट उघडत आहे…') : t('Pay online (test mode)', 'ऑनलाइन भुगतान (टेस्ट मोड)', 'ऑनलाइन पैसे द्या (टेस्ट मोड)')}
    </button>
  );
}

/** Paid and closed, or a paid late-cancellation charge. */
export const hasReceipt = (b: Booking) => b.paymentStatus === 'Paid' && (b.status === 'Closed' || (b.status === 'Cancelled' && (b.cancelChargePaise ?? 0) > 0));

export function ReceiptButton({ booking }: { booking: Booking }) {
  return hasReceipt(booking) ? <ReceiptDownload bookingId={booking.id} bookingRef={booking.ref} /> : null;
}

/** Fetches the PDF with the session cookie (plain links fail the API's origin check). */
export function ReceiptDownload({ bookingId, bookingRef }: { bookingId: string; bookingRef: string }) {
  const { apiOrigin, t } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn btn-outline btn-small"
      disabled={busy}
      aria-busy={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadFile(apiOrigin, `/market/bookings/${bookingId}/receipt.pdf`, `SkillSetu-receipt-${bookingRef}.pdf`);
          toast(t('Receipt downloaded.', 'रसीद डाउनलोड हुई।', 'पावती डाउनलोड झाली.'));
        } catch (e) {
          toast(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Icon name="Download" size={14} /> {t('Receipt (PDF)', 'रसीद (PDF)', 'पावती (PDF)')}
    </button>
  );
}
