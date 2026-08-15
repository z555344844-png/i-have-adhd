/**
 * Environment configuration, validated once at boot.
 *
 * This package is server-only. It is deliberately not imported by
 * `apps/web` client code — a secret that can be imported into a browser
 * bundle eventually is.
 *
 * Two rules this file enforces:
 *   1. The process refuses to start with a bad or missing variable, rather
 *      than failing later inside a customer's checkout.
 *   2. In production, placeholder and development values are rejected. A
 *      staging secret that quietly reaches production is a worse outcome
 *      than a failed deploy.
 */

import { z } from "zod";

const nodeEnv = z.enum(["development", "test", "production"]);

/** Reject the obvious "I forgot to set this" values. */
const secret = (minLength = 16) =>
  z
    .string()
    .min(minLength, `must be at least ${minLength} characters`)
    .refine(
      (v) => !/^(changeme|placeholder|your[-_]?|xxx+|todo|secret|test)$/i.test(v.trim()),
      "looks like a placeholder value",
    );

const url = z.string().url();

export const envSchema = z
  .object({
    NODE_ENV: nodeEnv.default("development"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

    // ---- Public surface -------------------------------------------------
    /** Canonical public origin. Used for absolute URLs in SEO, invoices, links. */
    PUBLIC_SITE_URL: url,
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    /** Comma-separated allowed browser origins. */
    CORS_ORIGINS: z
      .string()
      .default("")
      .transform((v) =>
        v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),

    // ---- Platform datastores -------------------------------------------
    DATABASE_URL: z.string().startsWith("postgres"),
    REDIS_URL: z.string().startsWith("redis"),

    // ---- Odoo (the source of truth) -------------------------------------
    ODOO_URL: url,
    ODOO_DB: z.string().min(1),
    ODOO_USERNAME: z.string().min(1),
    /** Odoo API key, not the account password. Rotate per environment. */
    ODOO_API_KEY: secret(20),
    /** Shared secret for our `softspa_api` addon endpoints. */
    ODOO_ADDON_KEY: secret(32),
    /** Verifies webhooks Odoo sends us. */
    ODOO_WEBHOOK_SECRET: secret(32),
    ODOO_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),

    // ---- Payments: HyperPay ---------------------------------------------
    HYPERPAY_BASE_URL: url.default("https://eu-test.oppwa.com"),
    HYPERPAY_ACCESS_TOKEN: secret(20),
    /** One entity ID per brand group — Mada and cards are separate entities. */
    HYPERPAY_ENTITY_ID_CARD: z.string().min(8),
    HYPERPAY_ENTITY_ID_MADA: z.string().min(8),
    HYPERPAY_ENTITY_ID_APPLEPAY: z.string().min(8).optional(),
    HYPERPAY_ENTITY_ID_STCPAY: z.string().min(8).optional(),
    /**
     * HyperPay encrypts its webhooks rather than signing them, so this key is
     * what authenticates them — it is the only thing between the webhook
     * endpoint and anyone who wants a free treatment.
     *
     * Exactly 32 bytes, hex. A wrong length fails every notification with an
     * opaque decryption error at 3am, so it is checked at boot instead.
     */
    HYPERPAY_WEBHOOK_SECRET: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, "must be exactly 32 bytes, hex-encoded (64 characters)"),

    // ---- WhatsApp: Meta Cloud API ---------------------------------------
    WHATSAPP_PHONE_NUMBER_ID: z.string().min(5),
    WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().min(5),
    WHATSAPP_ACCESS_TOKEN: secret(32),
    /** Echoed back during Meta's webhook verification handshake. */
    WHATSAPP_VERIFY_TOKEN: secret(24),
    /** Validates the X-Hub-Signature-256 on inbound webhooks. */
    WHATSAPP_APP_SECRET: secret(32),
    WHATSAPP_API_VERSION: z.string().default("v21.0"),

    // ---- AI --------------------------------------------------------------
    ANTHROPIC_API_KEY: secret(32),
    ANTHROPIC_MODEL_CHAT: z.string().default("claude-sonnet-5"),
    ANTHROPIC_MODEL_REPORT: z.string().default("claude-opus-5"),

    // ---- Platform secrets ------------------------------------------------
    /** Signs session JWTs. */
    JWT_SECRET: secret(32),
    /** AES-256-GCM key for field-level encryption, 32 bytes base64. */
    ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded"),

    // ---- Operations ------------------------------------------------------
    /** Where the daily report goes. Comma-separated E.164 numbers. */
    REPORT_RECIPIENTS_WHATSAPP: z
      .string()
      .default("")
      .transform((v) =>
        v
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    REPORT_SEND_HOUR_RIYADH: z.coerce.number().int().min(0).max(23).default(8),
    SENTRY_DSN: url.optional(),
    OTEL_EXPORTER_OTLP_ENDPOINT: url.optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;

    // Production-only invariants. These are the mistakes that are cheap to
    // make and expensive to discover in front of a customer.
    if (!env.PUBLIC_SITE_URL.startsWith("https://")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["PUBLIC_SITE_URL"],
        message: "must be https in production",
      });
    }

    if (env.HYPERPAY_BASE_URL.includes("test")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["HYPERPAY_BASE_URL"],
        message: "points at the HyperPay test host in production",
      });
    }

    if (env.CORS_ORIGINS.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ORIGINS"],
        message: "must be set explicitly in production",
      });
    }

    if (env.CORS_ORIGINS.some((o) => o === "*" || o.startsWith("http://"))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ORIGINS"],
        message: "must not include a wildcard or a plaintext http origin in production",
      });
    }

    for (const [key, value] of Object.entries(env)) {
      if (typeof value === "string" && /localhost|127\.0\.0\.1/.test(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: "points at localhost in production",
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Parse and validate. On failure this throws with every problem listed at
 * once — one deploy cycle per fix is too slow when a dozen variables are new.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const lines = result.error.issues.map((issue) => {
      const key = issue.path.join(".") || "(root)";
      return `  - ${key}: ${issue.message}`;
    });
    throw new Error(
      `Invalid environment configuration:\n${lines.join("\n")}\n\n` +
        `See .env.example for the full list and docs/setup.md for how to obtain each value.`,
    );
  }

  return result.data;
}

/**
 * The set of variable names that must never appear in a log line, an error
 * report, or a support ticket. Used by the logger's redaction config.
 */
export const SECRET_ENV_KEYS = [
  "ODOO_API_KEY",
  "ODOO_ADDON_KEY",
  "ODOO_WEBHOOK_SECRET",
  "HYPERPAY_ACCESS_TOKEN",
  "HYPERPAY_WEBHOOK_SECRET",
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_VERIFY_TOKEN",
  "WHATSAPP_APP_SECRET",
  "ANTHROPIC_API_KEY",
  "JWT_SECRET",
  "ENCRYPTION_KEY",
  "DATABASE_URL",
  "REDIS_URL",
] as const;
