import { when } from './format.ts';
// Browser client for the SkillSetu API. Session cookies are HTTP-only and sent
// with credentials; state-changing requests carry the CSRF marker header the
// API requires.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(reason);
  }
}
export type Api = <T = unknown>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;

export function createApi(origin: string): Api {
  const base = origin.replace(/\/$/, '') + '/api/v1/auth';
  return async function api<T>(path: string, options: { method?: string; body?: unknown } = {}) {
    const method = options.method ?? (options.body === undefined ? 'GET' : 'POST');
    let response: Response;
    try {
      response = await fetch(base + path, {
        method,
        credentials: 'include',
        headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-SkillSetu-Request': '1' },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch {
      throw new ApiError(0, 'network');
    }
    const text = await response.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!response.ok) throw new ApiError(response.status, (payload as { error?: string } | null)?.error ?? 'request_failed');
    return payload as T;
  };
}

const messages: Record<string, string> = {
  network: 'Cannot reach the SkillSetu service. Check that the API is running and try again.',
  invalid_credentials: 'Email, password or code is not right. Check the details and try again.',
  try_later: 'Too many attempts. Please wait a few minutes and try again.',
  invalid_request: 'Some details are missing or not in the right format.',
  role_denied: 'This account cannot do that.',
  origin_denied: 'Open SkillSetu from http://127.0.0.1 (not localhost) so the secure session works.',
  slot_taken: 'This professional already has a job at that time. Pick another time or professional.',
  slot_out_of_range: 'Choose one of the times offered in the list.',
  cancel_charge_applies: 'The professional is on the way, so the visit charge applies. Confirm to cancel and pay it.',
  too_early: 'You can report that the professional did not come 45 minutes after the start of the window.',
  reason_required: 'For a rating of 2 or less, pick a reason or write a few words.',
  review_locked: 'Reviews can be edited only for 48 hours.',
  rework_not_allowed: 'Rework can be requested once, within 7 days of the job closing.',
  already_reported: 'This has already been reported.',
  hold_expired: 'The time we held for you has ended. Choose the time again.',
  no_professional_available: 'No verified professional is free at that time. Choose another time or area.',
  professional_offline: 'This professional is not online for an immediate visit. Choose a time instead.',
  professional_required: 'Choose a professional, or use “Book best match”.',
  offer_expired: 'This job offer has expired and was passed to another professional.',
  visit_fee_outside_band: 'The visit charge must be inside the band shown for your trade.',
  profile_required: 'Finish your professional profile first.',
  slot_required: 'Choose a date and time for the visit.',
  professional_not_eligible: 'This professional is not verified for that trade.',
  professional_unavailable: 'This professional is not taking jobs right now.',
  booking_state: 'This booking has already moved on. Refreshing the latest status.',
  items_pending: 'Approve or decline the extra work before paying.',
  wrong_code: 'That start code does not match. Ask the customer to read it again.',
  too_many_attempts: 'Too many wrong codes. Ask the customer to contact support.',
  review_not_allowed: 'A review can be left once, after a paid job.',
  address_limit: 'You can save up to 10 addresses. Remove one to add another.',
  not_found: 'This item no longer exists. Refresh and try again.',
  unknown_locality: 'Choose a locality from the list.',
  case_locked: 'This application is already with the reviewers.',
  version_conflict: 'This page is out of date. Refresh and try again.',
  decision_conflict: 'Someone else updated this case. Refresh and try again.',
  invalid_decision: 'Every skill needs an outcome and a reason.',
  unavailable: 'The service is temporarily unavailable. Try again shortly.',
  code_expired: 'This code has expired or was replaced by a newer one. Tap “Resend code” to get a fresh code.',
  code_wrong: 'That code is not right. Check the latest message and type all 6 digits.',
  code_locked: 'Too many wrong codes. Tap “Resend code” to get a new one.',
  delivery_failed: 'We could not send the code just now. Wait a moment and tap “Resend code”.',
};
export function errorText(error: unknown) {
  if (error instanceof ApiError) return messages[error.reason] ?? 'Something went wrong (' + error.reason + '). Please try again.';
  return 'Something went wrong. Please try again.';
}
export { rupees } from './format.ts';
/** English date and time for the staff console; the web app uses when(iso, locale). */
export const dateTime = (iso: string) => when(iso, 'en');
