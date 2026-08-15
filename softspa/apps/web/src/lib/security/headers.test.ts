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
