import type {MetadataRoute} from 'next';
// Installable web app (PWA): standalone window, SkillSetu colours and shortcuts to the two most used pages.
export default function manifest():MetadataRoute.Manifest {
  return {
    id: '/en',
    name: 'SkillSetu: verified home services in Pune',
    short_name: 'SkillSetu',
    description: 'Book verified electricians, plumbers and other skilled professionals in Pune.',
    lang: 'en-IN',
    start_url: '/en',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#faf7f1',
    theme_color: '#194b90',
    categories: ['lifestyle', 'utilities'],
    icons: [192, 512].map(size => ({src: '/brand/icon-' + size + '.png', sizes: size + 'x' + size, type: 'image/png', purpose: 'any'})),
    shortcuts: [
      {name: 'Find a professional', short_name: 'Find', url: '/en/find', icons: [{src: '/brand/icon-192.png', sizes: '192x192'}]},
      {name: 'My bookings', short_name: 'Bookings', url: '/en/bookings', icons: [{src: '/brand/icon-192.png', sizes: '192x192'}]},
    ],
  };
}
