import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

// Staff console security headers for `vite preview` (Phase I). The built console is a plain SPA
// with no inline scripts, so scripts may come only from this origin. The production host must send
// the same headers (docs/SECURITY.md).
const api = new URL(process.env.VITE_API_ORIGIN ?? 'http://127.0.0.1:4100').origin;
export const staffHeaders = {
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self'",
    `connect-src 'self' ${api}`, "media-src 'self' blob:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
};
export default defineConfig({plugins: [react()], preview: {headers: staffHeaders}});
