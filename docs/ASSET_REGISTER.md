# Assets

`apps/web/public/brand/skillsetu-logo.png` — exact logo copied from user-supplied P0 archive. User supplied for project; confirm ownership before public launch. No third-party photos, hotlinks or iStock assets included.

## Phase 2 public site

- The 192px and 512px PWA icons in apps/web/public/brand are resized versions of the supplied bridge logo. The existing brand ownership review still applies.
- apps/web/public/brand/electrician-goa.webp shows an electrician in Goa. Frederick Noronha photographed the scene on August 11, 2018. The file is a resized WebP derivative, with metadata removed and responsive cropping in the hero. The derivative is distributed under CC BY-SA 4.0. Credit and licence links appear directly beneath it. It illustrates a trade and does not represent a registered Pune professional. [Source](https://commons.wikimedia.org/wiki/File:Electrician_at_work,_Goa,_India.jpg) · [Licence](https://creativecommons.org/licenses/by-sa/4.0/)

## December 2026 UI alignment

- The visual design (colours, layout, components) follows the team's Review-2 prototype (`skillsetu-postgresql-updated`). Its Unsplash hotlink was not carried over; the hero keeps the licensed Goa photograph above.
- `apps/web/public/brand/skillsetu-mark.png` and `skillsetu-logo-480.png` are crops and resizes of the supplied bridge logo, also copied to `apps/admin/public/brand`.
- DM Sans and Manrope (SIL Open Font Licence 1.1) are self-hosted as Latin woff2 files in `apps/web/public/fonts` and `apps/admin/public/fonts`, taken from the `@fontsource` packages. Devanagari text falls back to Nirmala UI or Noto Sans Devanagari.
- Icon outlines in `packages/ui/src/icons.tsx` come from Lucide (ISC licence, https://lucide.dev), copied as static path strings so no new npm dependency is needed.
