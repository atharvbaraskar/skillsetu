import {resolve} from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: process.env.SKILLSETU_STANDALONE === '1' ? 'standalone' : undefined,
  outputFileTracingRoot: resolve(__dirname, '../..'),
  transpilePackages: ['@skillsetu/ui', '@skillsetu/i18n', '@skillsetu/contracts'],
  experimental: {globalNotFound: true, cpus: 1},
  async redirects() { return [{source: '/', destination: '/en', permanent: false}]; },
  poweredByHeader: false,
  turbopack: {root: resolve(__dirname, '../..')},
};

export default config;
