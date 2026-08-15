import { type ChildProcess, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

/**
 * Boots the production build and waits for it to answer.
 *
 * These tests run against `next start`, not the dev server: the behaviours
 * under test — CSP nonce pairing, security headers, locale redirects — differ
 * between dev and production, and it is the production behaviour that matters.
 */

export const BASE_URL = `http://127.0.0.1:${process.env.E2E_PORT ?? 3499}`;

let server: ChildProcess | undefined;

export async function setup(): Promise<void> {
  server = spawn("pnpm", ["exec", "next", "start", "-p", new URL(BASE_URL).port], {
    cwd: new URL("..", import.meta.url).pathname,
    stdio: "pipe",
    env: {
      ...process.env,
      NODE_ENV: "production",
      PUBLIC_SITE_URL: BASE_URL,
      // A configured-but-unreachable gateway. No network call is made in
      // these tests: webhook rejection happens at decryption, before
      // anything is sent anywhere. Without this the endpoint answers 503
      // and the rejection path — the security boundary — goes untested.
      HYPERPAY_BASE_URL: "https://eu-test.oppwa.com",
      HYPERPAY_ACCESS_TOKEN: "e2e-access-token-000000",
      HYPERPAY_ENTITY_ID_CARD: "8a8294174b7ecb28014b9699220015ca",
      HYPERPAY_ENTITY_ID_MADA: "8a8294174b7ecb28014b9699220015cb",
      HYPERPAY_WEBHOOK_SECRET: "0123456789abcdef".repeat(4),
    },
  });

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE_URL}/ar`, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // Not listening yet.
    }
    await sleep(500);
  }

  throw new Error(`Server did not start at ${BASE_URL} within 60s`);
}

export async function teardown(): Promise<void> {
  server?.kill("SIGTERM");
  await sleep(300);
  if (server && !server.killed) server.kill("SIGKILL");
}
