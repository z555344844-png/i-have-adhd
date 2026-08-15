import { AppError } from "@softspa/core";

/**
 * Odoo's JSON-RPC wire format.
 *
 * The single most important thing to know about this API: **it answers HTTP
 * 200 for application errors.** A missing record, a permission failure and a
 * Python traceback all come back as 200 with an `error` member. Any client
 * that checks `response.ok` and stops there will treat failures as successes.
 */

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  method: "call";
  params: unknown;
  id: number;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: {
    name?: string;
    message?: string;
    debug?: string;
    arguments?: unknown[];
    exception_type?: string;
  };
}

export interface JsonRpcResponse<T> {
  jsonrpc: "2.0";
  id: number;
  result?: T;
  error?: JsonRpcError;
}

/**
 * The seam every test uses. Real code passes a fetch-backed transport; tests
 * pass a fake that replays recorded Odoo payloads, so the whole client is
 * exercisable without an Odoo instance.
 */
export interface Transport {
  post(path: string, body: JsonRpcRequest, signal: AbortSignal): Promise<unknown>;
}

export class FetchTransport implements Transport {
  constructor(
    private readonly baseUrl: string,
    private readonly extraHeaders: Record<string, string> = {},
  ) {}

  async post(path: string, body: JsonRpcRequest, signal: AbortSignal): Promise<unknown> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...this.extraHeaders,
      },
      body: JSON.stringify(body),
      signal,
    });

    // A non-200 here is infrastructure — a proxy, a maintenance page, a
    // wrong URL — not an Odoo application error. Worth distinguishing,
    // because the remedies are completely different.
    if (!response.ok) {
      throw new AppError("ODOO_UNAVAILABLE", {
        detail: `Odoo returned HTTP ${response.status} for ${path}`,
        retryable: response.status >= 500 || response.status === 429,
        context: { status: response.status },
      });
    }

    const text = await response.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      // Odoo behind a login page or an error page returns HTML with a 200.
      throw new AppError("ODOO_UNAVAILABLE", {
        detail: `Odoo returned a non-JSON body for ${path}: ${text.slice(0, 200)}`,
        retryable: true,
      });
    }
  }
}
