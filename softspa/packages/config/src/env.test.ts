import { describe, expect, it } from "vitest";
import { SECRET_ENV_KEYS, loadEnv } from "./env";

/** A complete, valid development environment. Tests mutate copies of it. */
function baseEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "development",
    PUBLIC_SITE_URL: "http://localhost:3000",
    DATABASE_URL: "postgresql://softspa:softspa@localhost:5432/softspa",
    REDIS_URL: "redis://localhost:6379",
    ODOO_URL: "https://softspa-staging.odoo.com",
    ODOO_DB: "softspa-staging",
    ODOO_USERNAME: "integration@softspa.sa",
    ODOO_API_KEY: "odoo-api-key-abcdefghijklm",
    ODOO_ADDON_KEY: "addon-key-abcdefghijklmnopqrstuvwxyz012",
    ODOO_WEBHOOK_SECRET: "odoo-webhook-abcdefghijklmnopqrstuvwxyz01",
    HYPERPAY_ACCESS_TOKEN: "hyperpay-token-abcdefghij",
    HYPERPAY_ENTITY_ID_CARD: "8a8294174b7ecb28014b9699220015ca",
    HYPERPAY_ENTITY_ID_MADA: "8a8294174b7ecb28014b9699220015cb",
    HYPERPAY_WEBHOOK_SECRET: "0123456789abcdef".repeat(4),
    WHATSAPP_PHONE_NUMBER_ID: "123456789012345",
    WHATSAPP_BUSINESS_ACCOUNT_ID: "987654321098765",
    WHATSAPP_ACCESS_TOKEN: "wa-access-token-abcdefghijklmnopqrst",
    WHATSAPP_VERIFY_TOKEN: "wa-verify-abcdefghijklmnop",
    WHATSAPP_APP_SECRET: "wa-app-secret-abcdefghijklmnopqrstuv",
    ANTHROPIC_API_KEY: "sk-ant-abcdefghijklmnopqrstuvwxyz0123",
    JWT_SECRET: "jwt-secret-abcdefghijklmnopqrstuvwxyz",
    ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
    ...overrides,
  };
}

describe("loadEnv", () => {
  it("accepts a complete development environment", () => {
    const env = loadEnv(baseEnv());
    expect(env.NODE_ENV).toBe("development");
    expect(env.API_PORT).toBe(3001);
    expect(env.ANTHROPIC_MODEL_CHAT).toBe("claude-sonnet-5");
    expect(env.WHATSAPP_API_VERSION).toBe("v21.0");
  });

  it("parses comma-separated lists into arrays", () => {
    const env = loadEnv(
      baseEnv({
        CORS_ORIGINS: "https://softspa.sa, https://www.softspa.sa",
        REPORT_RECIPIENTS_WHATSAPP: "966501234567,966559876543",
      }),
    );
    expect(env.CORS_ORIGINS).toEqual(["https://softspa.sa", "https://www.softspa.sa"]);
    expect(env.REPORT_RECIPIENTS_WHATSAPP).toEqual(["966501234567", "966559876543"]);
  });

  it("reports every problem at once instead of one per deploy", () => {
    const broken = baseEnv();
    delete broken.ODOO_URL;
    delete broken.JWT_SECRET;
    broken.DATABASE_URL = "mysql://nope";

    let message = "";
    try {
      loadEnv(broken);
    } catch (error) {
      message = (error as Error).message;
    }

    expect(message).toContain("ODOO_URL");
    expect(message).toContain("JWT_SECRET");
    expect(message).toContain("DATABASE_URL");
  });

  it("rejects a 32-byte-looking key that isn't 32 bytes", () => {
    expect(() =>
      loadEnv(baseEnv({ ENCRYPTION_KEY: Buffer.alloc(16, 1).toString("base64") })),
    ).toThrow(/ENCRYPTION_KEY/);
  });

  it("rejects a HyperPay notification key of the wrong length", () => {
    // A 16-byte key fails every webhook with an opaque decryption error.
    // Catching it at boot is far cheaper than catching it in production.
    expect(() => loadEnv(baseEnv({ HYPERPAY_WEBHOOK_SECRET: "abcd".repeat(4) }))).toThrow(
      /HYPERPAY_WEBHOOK_SECRET/,
    );
  });

  it("rejects a non-hex HyperPay notification key", () => {
    expect(() => loadEnv(baseEnv({ HYPERPAY_WEBHOOK_SECRET: "z".repeat(64) }))).toThrow(
      /HYPERPAY_WEBHOOK_SECRET/,
    );
  });

  it("rejects placeholder secrets", () => {
    expect(() => loadEnv(baseEnv({ JWT_SECRET: "changeme" }))).toThrow(/JWT_SECRET/);
  });
});

describe("production invariants", () => {
  function prodEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
    return baseEnv({
      NODE_ENV: "production",
      PUBLIC_SITE_URL: "https://softspa.sa",
      CORS_ORIGINS: "https://softspa.sa",
      DATABASE_URL: "postgresql://softspa:pw@db.internal:5432/softspa",
      REDIS_URL: "redis://cache.internal:6379",
      HYPERPAY_BASE_URL: "https://oppwa.com",
      ...overrides,
    });
  }

  it("accepts a well-formed production environment", () => {
    expect(() => loadEnv(prodEnv())).not.toThrow();
  });

  it("refuses to boot against the HyperPay test host", () => {
    expect(() => loadEnv(prodEnv({ HYPERPAY_BASE_URL: "https://eu-test.oppwa.com" }))).toThrow(
      /HYPERPAY_BASE_URL/,
    );
  });

  it("refuses a plaintext public URL", () => {
    expect(() => loadEnv(prodEnv({ PUBLIC_SITE_URL: "http://softspa.sa" }))).toThrow(
      /PUBLIC_SITE_URL/,
    );
  });

  it("refuses a wildcard CORS origin", () => {
    expect(() => loadEnv(prodEnv({ CORS_ORIGINS: "*" }))).toThrow(/CORS_ORIGINS/);
  });

  it("refuses a localhost value that leaked from a developer's .env", () => {
    expect(() =>
      loadEnv(prodEnv({ DATABASE_URL: "postgresql://u:p@localhost:5432/softspa" })),
    ).toThrow(/localhost/);
  });

  it("allows the test host outside production", () => {
    expect(() =>
      loadEnv(baseEnv({ HYPERPAY_BASE_URL: "https://eu-test.oppwa.com" })),
    ).not.toThrow();
  });
});

describe("SECRET_ENV_KEYS", () => {
  it("covers every credential the schema knows about", () => {
    // A new secret added to the schema but not to this list would be
    // eligible to appear in a log line.
    const env = loadEnv(baseEnv());
    const credentialish = Object.keys(env).filter((key) =>
      /KEY|SECRET|TOKEN|PASSWORD|DATABASE_URL|REDIS_URL/.test(key),
    );
    const uncovered = credentialish.filter(
      (key) =>
        !(SECRET_ENV_KEYS as readonly string[]).includes(key) &&
        // Public identifiers, not credentials.
        !["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_BUSINESS_ACCOUNT_ID"].includes(key),
    );
    expect(uncovered).toEqual([]);
  });
});
