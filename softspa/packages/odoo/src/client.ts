import { AppError, maskPhone } from "@softspa/core";
import { faultToAppError, isRetryableFault } from "./faults";
import { DEFAULT_LANGUAGES, type LanguageMap } from "./lang";
import {
  FetchTransport,
  type JsonRpcRequest,
  type JsonRpcResponse,
  type Transport,
} from "./transport";

export interface OdooClientOptions {
  url: string;
  db: string;
  username: string;
  /** Odoo API key. Never an account password. */
  apiKey: string;
  timeoutMs?: number;
  /** Attempts for a *retryable* failure, including the first. */
  maxAttempts?: number;
  languages?: LanguageMap;
  transport?: Transport;
  /** Injected so tests can assert on log output without a global logger. */
  logger?: OdooLogger;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface OdooLogger {
  debug(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

const noopLogger: OdooLogger = {
  debug: () => {},
  warn: () => {},
  error: () => {},
};

export interface CallOptions {
  /** Odoo context — `lang`, `tz`, `allowed_company_ids`, `active_test`. */
  context?: Record<string, unknown>;
  kwargs?: Record<string, unknown>;
  /** Overrides the client default for one call. */
  timeoutMs?: number;
}

/**
 * A typed Odoo JSON-RPC client.
 *
 * Deliberately small: it authenticates, it makes `execute_kw` calls, it turns
 * Odoo faults into `AppError`s, and it retries only what is genuinely safe to
 * retry. Domain knowledge lives in the repositories, not here.
 */
export class OdooClient {
  private readonly transport: Transport;
  private readonly logger: OdooLogger;
  private readonly sleep: (ms: number) => Promise<void>;
  readonly languages: LanguageMap;
  readonly db: string;

  private requestId = 0;
  /** Cached uid. Odoo uids are stable for the life of the user record. */
  private uid: number | undefined;
  private authInFlight: Promise<number> | undefined;

  constructor(private readonly options: OdooClientOptions) {
    this.transport = options.transport ?? new FetchTransport(options.url);
    this.logger = options.logger ?? noopLogger;
    this.languages = options.languages ?? DEFAULT_LANGUAGES;
    this.db = options.db;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  private get timeoutMs(): number {
    return this.options.timeoutMs ?? 15_000;
  }

  private get maxAttempts(): number {
    return this.options.maxAttempts ?? 3;
  }

  /**
   * Resolve the uid, authenticating if needed.
   *
   * Concurrent callers share one in-flight login. Without this, a cold start
   * that fans out to six catalogue reads issues six logins, and Odoo's login
   * path is slow and rate-limited.
   */
  async authenticate(): Promise<number> {
    if (this.uid !== undefined) return this.uid;
    if (this.authInFlight) return this.authInFlight;

    this.authInFlight = (async () => {
      const result = await this.rpc<number | false>("/jsonrpc", {
        service: "common",
        method: "login",
        args: [this.options.db, this.options.username, this.options.apiKey],
      });

      // Odoo returns `false` for bad credentials rather than raising.
      if (typeof result !== "number" || result === 0) {
        throw new AppError("UNAUTHORIZED", {
          detail:
            "Odoo rejected the integration credentials. Check ODOO_DB, ODOO_USERNAME and ODOO_API_KEY.",
          retryable: false,
        });
      }

      this.uid = result;
      this.logger.debug("Authenticated with Odoo", { uid: result, db: this.options.db });
      return result;
    })();

    try {
      return await this.authInFlight;
    } finally {
      this.authInFlight = undefined;
    }
  }

  /** Drop the cached uid, so the next call re-authenticates. */
  invalidateSession(): void {
    this.uid = undefined;
  }

  /**
   * `execute_kw` — the workhorse. Everything the repositories do goes through
   * here.
   */
  async callKw<T>(
    model: string,
    method: string,
    args: unknown[] = [],
    options: CallOptions = {},
  ): Promise<T> {
    const uid = await this.authenticate();

    const kwargs = { ...options.kwargs };
    if (options.context) {
      kwargs.context = { ...(kwargs.context as object | undefined), ...options.context };
    }

    try {
      return await this.rpc<T>(
        "/jsonrpc",
        {
          service: "object",
          method: "execute_kw",
          args: [this.options.db, uid, this.options.apiKey, model, method, args, kwargs],
        },
        { model, method },
        options.timeoutMs,
      );
    } catch (error) {
      // A session that expired server-side surfaces as AccessDenied. Retry
      // once with a fresh login before giving up — otherwise a long-lived
      // process starts failing every request after an Odoo restart.
      if (error instanceof AppError && error.code === "UNAUTHORIZED" && this.uid !== undefined) {
        this.invalidateSession();
        this.logger.warn("Odoo session rejected; re-authenticating", { model, method });
        const freshUid = await this.authenticate();
        return this.rpc<T>(
          "/jsonrpc",
          {
            service: "object",
            method: "execute_kw",
            args: [this.options.db, freshUid, this.options.apiKey, model, method, args, kwargs],
          },
          { model, method },
          options.timeoutMs,
        );
      }
      throw error;
    }
  }

  /** `search_read` with the arguments in the order Odoo actually wants them. */
  async searchRead<T>(
    model: string,
    domain: unknown[],
    fields: string[],
    options: CallOptions & { limit?: number; offset?: number; order?: string } = {},
  ): Promise<T[]> {
    const { limit, offset, order, ...rest } = options;
    return this.callKw<T[]>(model, "search_read", [domain, fields], {
      ...rest,
      kwargs: {
        ...rest.kwargs,
        ...(limit !== undefined ? { limit } : {}),
        ...(offset !== undefined ? { offset } : {}),
        ...(order !== undefined ? { order } : {}),
      },
    });
  }

  async read<T>(
    model: string,
    ids: number[],
    fields: string[],
    options: CallOptions = {},
  ): Promise<T[]> {
    if (ids.length === 0) return [];
    return this.callKw<T[]>(model, "read", [ids, fields], options);
  }

  /**
   * Read the same records in both languages and hand back a pair.
   *
   * Odoo returns one language per call — there is no "give me all
   * translations" on the external API. Two calls is the honest cost of a
   * bilingual site, and doing it here means no caller forgets the second one
   * and quietly ships English service names to Arabic visitors.
   */
  async readBilingual<T extends { id: number }>(
    model: string,
    domain: unknown[],
    fields: string[],
    options: CallOptions & { limit?: number; order?: string } = {},
  ): Promise<{ ar: Map<number, T>; en: Map<number, T> }> {
    const [arRecords, enRecords] = await Promise.all([
      this.searchRead<T>(model, domain, fields, {
        ...options,
        context: { ...options.context, lang: this.languages.ar },
      }),
      this.searchRead<T>(model, domain, fields, {
        ...options,
        context: { ...options.context, lang: this.languages.en },
      }),
    ]);

    return {
      ar: new Map(arRecords.map((record) => [record.id, record])),
      en: new Map(enRecords.map((record) => [record.id, record])),
    };
  }

  /** POST a JSON-RPC envelope, with timeout, retry and fault mapping. */
  private async rpc<T>(
    path: string,
    params: unknown,
    logContext: Record<string, unknown> = {},
    timeoutMs?: number,
  ): Promise<T> {
    const budget = timeoutMs ?? this.timeoutMs;
    let lastError: unknown;

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      const request: JsonRpcRequest = {
        jsonrpc: "2.0",
        method: "call",
        params,
        id: (this.requestId += 1),
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), budget);

      try {
        const raw = await this.transport.post(path, request, controller.signal);
        const response = raw as JsonRpcResponse<T>;

        if (response.error) {
          const appError = faultToAppError(response.error, logContext);
          if (isRetryableFault(response.error) && attempt < this.maxAttempts) {
            lastError = appError;
            await this.backoff(attempt);
            continue;
          }
          throw appError;
        }

        // A successful call with no `result` member is Odoo returning null,
        // which is legitimate for a write. Undefined is not.
        if (!("result" in response)) {
          throw new AppError("ODOO_REJECTED", {
            detail: "Odoo response contained neither a result nor an error",
            context: logContext,
          });
        }

        return response.result as T;
      } catch (error) {
        if (error instanceof AppError) {
          if (error.retryable && attempt < this.maxAttempts) {
            lastError = error;
            this.logger.warn("Retrying Odoo call", { ...logContext, attempt });
            await this.backoff(attempt);
            continue;
          }
          throw error;
        }

        // AbortError from the timeout, or a network failure.
        const isAbort = error instanceof Error && error.name === "AbortError";
        const wrapped = new AppError("ODOO_UNAVAILABLE", {
          detail: isAbort
            ? `Odoo call timed out after ${budget}ms`
            : `Odoo call failed: ${error instanceof Error ? error.message : String(error)}`,
          cause: error,
          retryable: true,
          context: logContext,
        });

        if (attempt < this.maxAttempts) {
          lastError = wrapped;
          this.logger.warn("Retrying Odoo call", { ...logContext, attempt });
          await this.backoff(attempt);
          continue;
        }
        throw wrapped;
      } finally {
        clearTimeout(timer);
      }
    }

    throw lastError instanceof AppError
      ? lastError
      : new AppError("ODOO_UNAVAILABLE", { detail: "Odoo call exhausted all attempts" });
  }

  /** Exponential backoff with jitter, so retries don't synchronise. */
  private async backoff(attempt: number): Promise<void> {
    const base = 200 * 2 ** (attempt - 1);
    const jitter = Math.floor(cryptoRandom() * base * 0.5);
    await this.sleep(base + jitter);
  }
}

function cryptoRandom(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return (buffer[0] as number) / 0x1_0000_0000;
}

/** Redact anything identity-shaped before it reaches a log line. */
export function safeLogValue(value: unknown): unknown {
  if (typeof value === "string" && /^\+?\d{9,15}$/.test(value)) return maskPhone(value);
  return value;
}
