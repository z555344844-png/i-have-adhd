import createIntlMiddleware from "next-intl/middleware";
import { NextRequest, type NextResponse } from "next/server";
import { routing } from "./i18n/routing";
import { buildCsp, generateNonce, staticSecurityHeaders } from "./lib/security/headers";

const intlMiddleware = createIntlMiddleware(routing);

const isDevelopment = process.env.NODE_ENV !== "production";
const odooOrigin = process.env.ODOO_URL ? new URL(process.env.ODOO_URL).origin : undefined;
const paymentOrigin = process.env.HYPERPAY_BASE_URL
  ? new URL(process.env.HYPERPAY_BASE_URL).origin
  : undefined;

export default function middleware(request: NextRequest) {
  const nonce = generateNonce();
  const csp = buildCsp({ nonce, odooOrigin, paymentOrigin, isDevelopment });

  // The nonce has to reach the server components that render <script> tags,
  // and the only channel from middleware into rendering is a request header.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = intlMiddleware(
    new NextRequest(request, { headers: requestHeaders }),
  ) as NextResponse;

  response.headers.set("Content-Security-Policy", csp);
  for (const [key, value] of Object.entries(staticSecurityHeaders(isDevelopment, paymentOrigin))) {
    response.headers.set(key, value);
  }

  return response;
}

export const config = {
  /*
   * Everything except Next internals and static assets. Written as an
   * exclusion so a new route is protected by default — an allowlist would
   * mean every new page ships without headers until someone remembers.
   */
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\..*).*)"],
};
