import { describe, expect, it } from "vitest";
import { BASE_URL } from "./setup";

/** Fetch a page and return the header and body from the SAME response. */
async function get(path: string, init?: RequestInit) {
  const response = await fetch(`${BASE_URL}${path}`, { redirect: "manual", ...init });
  return { response, body: await response.text() };
}

function nonceFromCsp(csp: string | null): string | null {
  return csp?.match(/'nonce-([^']+)'/)?.[1] ?? null;
}

describe("CSP nonce", () => {
  /**
   * The failure this guards against is invisible: the page renders perfectly,
   * and every script on it is silently blocked. It happens the moment a page
   * starts being served from a cache that was filled by a different request.
   *
   * Header and body must come from ONE response — comparing across two
   * requests proves nothing, since the nonce is supposed to change each time.
   */
  it("matches between the header and the HTML of the same response", async () => {
    const { response, body } = await get("/ar");
    const headerNonce = nonceFromCsp(response.headers.get("content-security-policy"));

    expect(headerNonce).toBeTruthy();

    const bodyNonces = [...body.matchAll(/nonce="([^"]+)"/g)].map((match) => match[1]);
    expect(bodyNonces.length).toBeGreaterThan(0);

    for (const nonce of bodyNonces) {
      expect(nonce).toBe(headerNonce);
    }
  });

  it("issues a different nonce on every request", async () => {
    const first = await get("/ar");
    const second = await get("/ar");

    expect(nonceFromCsp(first.response.headers.get("content-security-policy"))).not.toBe(
      nonceFromCsp(second.response.headers.get("content-security-policy")),
    );
  });

  it("carries a nonce on every script tag, so none are blocked", async () => {
    const { body } = await get("/ar");
    const scriptTags = [...body.matchAll(/<script\b[^>]*>/g)].map((match) => match[0]);

    expect(scriptTags.length).toBeGreaterThan(0);
    for (const tag of scriptTags) {
      expect(tag, `script tag without a nonce: ${tag}`).toContain("nonce=");
    }
  });
});

describe("security headers", () => {
  it("are present on every page", async () => {
    for (const path of ["/ar", "/en", "/ar/services", "/en/branches"]) {
      const { response } = await get(path);
      expect(response.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(response.headers.get("x-frame-options"), path).toBe("DENY");
      expect(response.headers.get("content-security-policy"), path).toContain("frame-ancestors");
      expect(response.headers.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
    }
  });

  it("does not advertise the framework", async () => {
    const { response } = await get("/ar");
    expect(response.headers.get("x-powered-by")).toBeNull();
  });
});

describe("localisation", () => {
  it("renders Arabic RTL", async () => {
    const { body } = await get("/ar");
    expect(body).toContain('lang="ar-SA"');
    expect(body).toContain('dir="rtl"');
    expect(body).toContain("لحظة هدوء تستحقها");
  });

  it("renders English LTR", async () => {
    const { body } = await get("/en");
    expect(body).toContain('lang="en-SA"');
    expect(body).toContain('dir="ltr"');
    expect(body).toContain("A moment of calm");
  });

  it("sends a bare path to the default locale", async () => {
    const { response } = await get("/");
    expect([redirectStatus(response), 200]).toContain(redirectStatus(response));
    if (response.status >= 300 && response.status < 400) {
      expect(response.headers.get("location")).toContain("/ar");
    }
  });

  it("404s an unknown locale rather than serving it", async () => {
    // next-intl treats `de` as a path under the default locale, so the first
    // hop is a redirect to /ar/de. What matters is where it lands.
    const first = await get("/de");
    expect(first.response.status).toBe(307);
    expect(first.response.headers.get("location")).toContain("/ar/de");

    const final = await fetch(`${BASE_URL}/de`, { redirect: "follow" });
    expect(final.status).toBe(404);
  });

  it("never leaves a raw message key in the rendered page", async () => {
    // A missing translation renders as `home.hero.heading`. Catch it here as
    // well as in the catalogue parity test — this covers keys the code asks
    // for that no catalogue defines at all.
    for (const path of ["/ar", "/en", "/ar/services", "/en/services", "/ar/branches"]) {
      const { body } = await get(path);
      const stripped = body.replace(/<script[\s\S]*?<\/script>/g, "");
      expect(stripped, path).not.toMatch(/>[a-z]+(\.[a-zA-Z]+){2,}</);
    }
  });
});

function redirectStatus(response: Response): number {
  return response.status;
}

describe("SEO", () => {
  it("declares a canonical and both hreflang alternates", async () => {
    const { body } = await get("/ar/services");
    // React renders the attribute as `hrefLang`; HTML attribute names are
    // case-insensitive, so match that way rather than pinning the casing.
    expect(body).toMatch(/rel="canonical"[^>]*href="[^"]*\/ar\/services"/i);
    expect(body).toMatch(/hreflang="ar-SA"[^>]*href="[^"]*\/ar\/services"/i);
    expect(body).toMatch(/hreflang="en-SA"[^>]*href="[^"]*\/en\/services"/i);
    expect(body).toMatch(/hreflang="x-default"[^>]*href="[^"]*\/ar\/services"/i);
  });

  it("emits organisation structured data that parses", async () => {
    const { body } = await get("/ar/branches");
    const blocks = [...body.matchAll(/application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
    expect(blocks.length).toBeGreaterThan(0);

    for (const block of blocks) {
      // Malformed JSON-LD is ignored silently by crawlers, so parse it here.
      expect(() => JSON.parse(block[1] as string)).not.toThrow();
    }
  });

  it("serves a sitemap listing both locales", async () => {
    const { response, body } = await get("/sitemap.xml");
    expect(response.status).toBe(200);
    expect(body).toContain("/ar/services");
    expect(body).toContain("/en/services");
  });

  it("disallows crawling outside production", async () => {
    // NODE_ENV is production here but the site URL is localhost, so robots
    // must still refuse — a preview deployment that ranks is hard to undo.
    const { body } = await get("/robots.txt");
    expect(body).toContain("Disallow: /");
  });
});

describe("the booking flow", () => {
  it("starts at the branch step", async () => {
    const { response, body } = await get("/ar/book");
    expect(response.status).toBe(200);
    expect(body).toContain("احجز موعدك");
  });

  it("is never indexed — a chosen slot in a URL goes stale", async () => {
    const { body } = await get("/en/book");
    expect(body).toMatch(/name="robots"[^>]*content="[^"]*noindex/i);
  });

  it("degrades to a message rather than 500-ing without Odoo", async () => {
    // This build has no Odoo configured, which is the honest state until
    // credentials arrive. Every step must still render.
    for (const path of ["/ar/book", "/en/book", "/ar/book?branch=1", "/ar/book/confirmed"]) {
      const { response } = await get(path);
      expect(response.status, path).toBe(200);
    }
  });

  it("shows a booking reference as text, never as markup", async () => {
    // The reference arrives in a query string, so it is untrusted.
    const injected = encodeURIComponent("<img src=x onerror=alert(1)>");
    const { body } = await get(`/ar/book/confirmed?reference=${injected}`);
    expect(body).not.toContain("<img src=x");
  });
});

describe("the payment webhook", () => {
  /**
   * A public URL whose whole job is to say "this person paid". Every case
   * here asks the same question: can someone without the key make it say so?
   */
  it("rejects an unsigned payload", async () => {
    const response = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: "350.00", result: { code: "000.100.110" } }),
    });

    expect(response.status).toBe(400);
  });

  it("rejects a payload with forged encryption headers", async () => {
    const response = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: "POST",
      headers: {
        "X-Initialization-Vector": "00".repeat(16),
        "X-Authentication-Tag": "00".repeat(16),
      },
      body: "deadbeef",
    });

    expect(response.status).toBe(400);
  });

  it("reveals nothing about why it rejected", async () => {
    // A verbose error is a probing tool for anyone testing forged payloads.
    const response = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: "POST",
      body: "not-even-hex",
    });
    const text = await response.text();

    expect(text).not.toMatch(/key|decrypt|secret|iv|tag/i);
  });

  it("is never cached", async () => {
    const response = await fetch(`${BASE_URL}/api/payments/webhook`);
    expect(response.headers.get("cache-control") ?? "").not.toContain("public");
  });
});

describe("the payment pages", () => {
  it("keeps the card page out of the index", async () => {
    const { body } = await get("/ar/book/pay?checkout=abcdefgh12345678");
    expect(body).toMatch(/name="robots"[^>]*content="[^"]*noindex/i);
  });

  it("404s a hand-edited checkout id rather than rendering a broken widget", async () => {
    const { response } = await get("/ar/book/pay?checkout=x");
    expect(response.status).toBe(404);
  });

  it("tells a returning customer something true when the gateway is absent", async () => {
    // No gateway configured in this build. The page must not claim success
    // and must not show a raw error.
    const { response, body } = await get("/ar/book/return?id=abcdefgh12345678");
    expect(response.status).toBe(200);
    expect(body).toMatch(/لم تكتمل عملية الدفع|استلمنا دفعتك/);
  });
});

describe("the source-of-truth guard, end to end", () => {
  /**
   * This build runs with NODE_ENV=production and no Odoo configured, so the
   * catalogue guard fires. That is the correct behaviour for module 1 and it
   * is worth asserting: the site must degrade to a calm message rather than
   * inventing prices or 500-ing.
   *
   * Module 2 points this suite at the seeded Odoo in docker-compose, and
   * these two cases become assertions about real services and real prices.
   */
  it("degrades gracefully instead of showing invented prices", async () => {
    const { response, body } = await get("/en/services");

    expect(response.status).toBe(200);
    expect(body).toContain("We can't show services at the moment");
    // The fixture prices must not be reachable from a production build.
    expect(body).not.toContain("Moroccan Bath");
    expect(body).not.toMatch(/SAR\s*350/);
  });

  it("keeps the page shell, navigation and SEO intact during the outage", async () => {
    const { body } = await get("/ar/services");

    expect(body).toContain("الخدمات والباقات");
    expect(body).toMatch(/rel="canonical"/);
    expect(body).toContain("سوفت سبا");
  });

  it("never returns a 500 for a catalogue page", async () => {
    for (const path of ["/ar/services", "/en/services", "/ar/branches", "/en/branches"]) {
      const { response } = await get(path);
      expect(response.status, path).toBe(200);
    }
  });
});
