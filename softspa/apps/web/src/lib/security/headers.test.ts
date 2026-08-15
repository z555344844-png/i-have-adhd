import { describe, expect, it } from "vitest";
import { buildCsp, generateNonce, staticSecurityHeaders } from "./headers";

function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp.split("; ").map((part) => {
      const [name, ...values] = part.split(" ");
      return [name as string, values];
    }),
  );
}

describe("buildCsp", () => {
  const csp = buildCsp({ nonce: "abc123", odooOrigin: "https://softspa.odoo.com" });
  const parsed = directives(csp);

  it("carries the per-request nonce", () => {
    expect(parsed.get("script-src")).toContain("'nonce-abc123'");
  });

  it("never allows inline scripts", () => {
    // The whole point of a nonce policy. If 'unsafe-inline' appears here, an
    // injected <script> executes and the CSP is decoration.
    expect(parsed.get("script-src")).not.toContain("'unsafe-inline'");
  });

  it("does not allow eval outside development", () => {
    expect(parsed.get("script-src")).not.toContain("'unsafe-eval'");
    const dev = directives(buildCsp({ nonce: "n", isDevelopment: true }));
    expect(dev.get("script-src")).toContain("'unsafe-eval'");
  });

  it("refuses to be framed", () => {
    expect(parsed.get("frame-ancestors")).toEqual(["'none'"]);
    expect(parsed.get("object-src")).toEqual(["'none'"]);
  });

  it("restricts form submissions and base tags to our own origin", () => {
    expect(parsed.get("form-action")).toEqual(["'self'"]);
    expect(parsed.get("base-uri")).toEqual(["'self'"]);
  });

  it("allows Odoo only for images and API calls, never for scripts", () => {
    expect(parsed.get("img-src")).toContain("https://softspa.odoo.com");
    expect(parsed.get("connect-src")).toContain("https://softspa.odoo.com");
    expect(parsed.get("script-src")).not.toContain("https://softspa.odoo.com");
  });

  it("omits the Odoo origin entirely when it isn't configured", () => {
    const withoutOdoo = directives(buildCsp({ nonce: "n" }));
    expect(withoutOdoo.get("img-src")).toEqual(["'self'", "data:", "blob:"]);
    expect(withoutOdoo.get("connect-src")).toEqual(["'self'"]);
  });

  it("upgrades insecure requests in production only", () => {
    expect(csp).toContain("upgrade-insecure-requests");
    expect(buildCsp({ nonce: "n", isDevelopment: true })).not.toContain(
      "upgrade-insecure-requests",
    );
  });

  it("allows websockets for HMR in development only", () => {
    expect(directives(buildCsp({ nonce: "n", isDevelopment: true })).get("connect-src")).toContain(
      "ws:",
    );
    expect(parsed.get("connect-src")).not.toContain("ws:");
  });
});

describe("staticSecurityHeaders", () => {
  const headers = staticSecurityHeaders();

  it("sets HSTS with preload in production", () => {
    expect(headers["Strict-Transport-Security"]).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );
  });

  it("omits HSTS in development so localhost isn't pinned to https", () => {
    // Setting HSTS on localhost poisons the developer's browser for every
    // other project on the same host.
    expect(staticSecurityHeaders(true)["Strict-Transport-Security"]).toBeUndefined();
  });

  it("denies camera, microphone and geolocation", () => {
    const policy = headers["Permissions-Policy"] ?? "";
    expect(policy).toContain("camera=()");
    expect(policy).toContain("microphone=()");
    expect(policy).toContain("geolocation=()");
  });

  it("blocks MIME sniffing and framing", () => {
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("DENY");
  });

  it("does not leak full URLs to other origins", () => {
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });
});

describe("payment gateway allowances", () => {
  const withGateway = directives(
    buildCsp({ nonce: "n", paymentOrigin: "https://eu-test.oppwa.com" }),
  );

  it("allows the gateway to frame its card form", () => {
    // Card details are collected inside the gateway's iframe, which keeps
    // them off our origin entirely and out of PCI scope beyond SAQ-A.
    expect(withGateway.get("frame-src")).toContain("https://eu-test.oppwa.com");
  });

  it("allows the gateway's widget script", () => {
    expect(withGateway.get("script-src")).toContain("https://eu-test.oppwa.com");
  });

  it("allows the gateway as a form target", () => {
    expect(withGateway.get("form-action")).toContain("https://eu-test.oppwa.com");
  });

  it("scopes every allowance to one exact origin, never a wildcard", () => {
    // The whole value of the arrangement is that only the gateway can render
    // inside our checkout. A bare `https:` or `*` source would allow any
    // host to inject a script into the payment page.
    for (const [directive, sources] of withGateway) {
      for (const source of sources) {
        expect(source, `${directive} allows ${source}`).not.toBe("*");
        expect(source, `${directive} allows ${source}`).not.toBe("https:");
        expect(source, `${directive} allows ${source}`).not.toMatch(/^https:\/\/\*/);
      }
    }
  });

  it("still refuses inline scripts with a gateway configured", () => {
    expect(withGateway.get("script-src")).not.toContain("'unsafe-inline'");
  });

  it("grants nothing when no gateway is configured", () => {
    const without = directives(buildCsp({ nonce: "n" }));
    expect(without.get("frame-src")).toEqual(["'self'"]);
    expect(without.get("form-action")).toEqual(["'self'"]);
  });

  it("enables the payment permission for Apple Pay on both origins", () => {
    const headers = staticSecurityHeaders(false, "https://eu-test.oppwa.com");
    expect(headers["Permissions-Policy"]).toContain('payment=(self "https://eu-test.oppwa.com")');
  });
});

describe("generateNonce", () => {
  it("produces a fresh value every call", () => {
    const nonces = new Set(Array.from({ length: 200 }, () => generateNonce()));
    expect(nonces.size).toBe(200);
  });

  it("produces a base64 value long enough to be unguessable", () => {
    const nonce = generateNonce();
    expect(nonce).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    expect(Buffer.from(nonce, "base64").length).toBeGreaterThanOrEqual(16);
  });
});
