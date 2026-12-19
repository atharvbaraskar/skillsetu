import {resolve} from 'node:path';
import type { NextConfig } from 'next';
import { securityHeaders } from './security-headers';

const config: NextConfig = {
  output: process.env.SKILLSETU_STANDALONE === '1' ? 'standalone' : undefined,
  outputFileTracingRoot: resolve(__dirname, '../..'),
  transpilePackages: ['@skillsetu/ui', '@skillsetu/i18n', '@skillsetu/contracts'],
  experimental: {globalNotFound: true, cpus: 1},
  async redirects() { return [{source: '/', destination: '/en', permanent: false}]; },
  async headers() {
    const headers = securityHeaders({ apiOrigin: process.env.SKILLSETU_API_ORIGIN ?? 'http://127.0.0.1:4100', dev: process.env.NODE_ENV !== 'production' });
    return [
      { source: '/:path*', headers },
      // The service worker and the offline page change rarely but must never be stale for long.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      // Fonts and brand images are versioned by file name: cache them for a year.
      { source: '/(fonts|brand)/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
    ];
  },
  poweredByHeader: false,
  turbopack: {root: resolve(__dirname, '../..')},
};

export default config;
