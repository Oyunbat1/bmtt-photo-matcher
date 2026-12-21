import { NextRequest, NextResponse } from 'next/server';
import { COOKIE, validToken } from './lib/auth';

// Every page and API needs a session, except the login page itself.
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const open = pathname === '/login' || pathname === '/api/login';
  const authed = validToken(req.cookies.get(COOKIE)?.value);

  if (!authed && !open) {
    if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Нэвтрээгүй байна.' }, { status: 401 });
    return NextResponse.redirect(new URL('/login', req.url));
  }
  if (authed && pathname === '/login') return NextResponse.redirect(new URL('/', req.url));

  // Changes must come from this site's own pages.
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.get('origin');
    if (origin && new URL(origin).host !== req.headers.get('host'))
      return NextResponse.json({ error: 'Буруу эх сурвалж.' }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|api/upload/).*)'] };
