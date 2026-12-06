import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import security from 'eslint-plugin-security';
import globals from 'globals';
export default tseslint.config(
  { ignores: ['**/node_modules/**','**/.next/**','**/dist/**','**/next-env.d.ts'] },
  js.configs.recommended,
  { ...security.configs.recommended, files: ['apps/**/*.{ts,tsx}', 'services/api/src/**/*.ts', 'packages/**/*.{ts,tsx}'] },
  ...tseslint.configs.recommended,
  { files: ['**/*.{js,mjs,ts,tsx}'], languageOptions: { globals: {...globals.node,...globals.browser} } },
  { files: ['**/*.{ts,tsx}'], rules: { 'no-undef': 'off' } },
);
