// Security headers for every web page (Phase I). The pages are statically generated, so the policy
// is a fixed header rather than a per-request nonce: a nonce would force every page, the home page
// included, to render per request. Scripts may come only from this site and Razorpay Checkout;
// Next's own inline bootstrap needs 'unsafe-inline', and 'unsafe-eval' is allowed only in
// development. Images: this site, data/blob URLs and OpenStreetMap tiles. Frames: Razorpay only.
// Nothing may frame SkillSetu.
export function securityHeaders({ apiOrigin, dev }: { apiOrigin: string; dev: boolean }) {
  const api = new URL(apiOrigin).origin;
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''} https://checkout.razorpay.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tile.openstreetmap.org",
    "font-src 'self'",
    `connect-src 'self' ${api} https://api.razorpay.com https://lumberjack.razorpay.com${dev ? ' ws: wss:' : ''}`,
    "media-src 'self' blob:",
    'frame-src https://api.razorpay.com https://checkout.razorpay.com',
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  return [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Frame-Options', value: 'DENY' },
    // Microphone for voice input and location for "use my location" and live tracking, on this site only.
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=(self), payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com"), usb=(), interest-cohort=()' },
    // Razorpay's UPI and bank pages open in a popup that must be able to report back.
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
    { key: 'Strict-Transport-Security', value: 'max-age=15552000; includeSubDomains' },
  ];
}
