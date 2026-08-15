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
    env: { ...process.env, NODE_ENV: "production", PUBLIC_SITE_URL: BASE_URL },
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
