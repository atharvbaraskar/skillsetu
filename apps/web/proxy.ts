import {NextResponse, type NextRequest} from 'next/server';
import localities from './content/localities.json';
import trades from './content/trades.json';

// Area pages render on demand, so an unknown area or trade would otherwise stream a "not found"
// page with status 200. Rewrite those to a path the static catch-all rejects: a real 404.
const places = new Set(localities.map(l => l.slug));
const kinds = new Set(trades.map(t => t.slug));

export function proxy(request: NextRequest) {
  const [, locale, , place, trade, ...rest] = request.nextUrl.pathname.split('/');
  if (places.has(place ?? '') && (trade === undefined || kinds.has(trade)) && !rest.length) return NextResponse.next();
  return NextResponse.rewrite(new URL(`/${locale}/not-found-area`, request.url));
}

export const config = {matcher: ['/:locale(en|hi|mr)/pune/:path*']};
