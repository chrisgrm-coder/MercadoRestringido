import { type NextRequest, NextResponse } from 'next/server';

const SESSION_COOKIES = ['better-auth.session_token', '__Secure-better-auth.session_token'];

/**
 * Optimistic guard for pages that need a session (checkout and account). It only checks
 * that a session cookie exists and sends guests to sign in; every page still asks the API
 * who the user is, so an expired or forged cookie gets no data.
 * Everything else (home, search, product pages) is public.
 */
export function proxy(request: NextRequest) {
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (hasSession) return NextResponse.next();

  const login = new URL('/login', request.url);
  login.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ['/checkout', '/account/:path*', '/sell/new'],
};
