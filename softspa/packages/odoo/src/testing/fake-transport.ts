import type { JsonRpcError, JsonRpcRequest, Transport } from "../transport";

/**
 * A scriptable stand-in for Odoo.
 *
 * The point is not to simulate Odoo — it is to replay exactly the wire shapes
 * Odoo produces, including the awkward ones (`false` for empty strings,
 * `[id, name]` for many2one, HTTP 200 carrying an error). Every recorded
 * payload in `fixtures.ts` is hand-written from the Odoo 17 external API
 * documentation and marked with what still needs confirming against a real
 * instance.
 */

export interface RecordedCall {
  model?: string;
  method?: string;
  /** Addon endpoint, for calls that don't go through execute_kw. */
  endpoint?: string;
  args?: unknown[];
  kwargs?: Record<string, unknown>;
  context?: Record<string, unknown>;
}

export type Responder = (call: RecordedCall) => unknown;

export class FakeTransport implements Transport {
  readonly calls: RecordedCall[] = [];
  /** Set to make the next N calls fail, to exercise the retry path. */
  private failures: (JsonRpcError | Error)[] = [];
  private handlers: { match: (call: RecordedCall) => boolean; respond: Responder }[] = [];

  /**
   * Register a handler for a model+method pair. Later handlers win.
   *
   * Overloaded rather than taking `Responder | unknown`: that union collapses
   * to `unknown`, which leaves every handler callback's parameter implicitly
   * `any` at the call site.
   */
  on(match: Partial<RecordedCall>, respond: Responder): this;
  on(match: Partial<RecordedCall>, respond: object | unknown[] | string | number | boolean): this;
  on(match: Partial<RecordedCall>, respond: unknown): this {
    const responder: Responder =
      typeof respond === "function" ? (respond as Responder) : () => respond;

    this.handlers.unshift({
      match: (call) =>
        (match.model === undefined || call.model === match.model) &&
        (match.method === undefined || call.method === match.method) &&
        (match.endpoint === undefined || call.endpoint === match.endpoint),
      respond: responder,
    });
    return this;
  }

  /** Queue failures consumed one per call, before any handler runs. */
  failNext(...errors: (JsonRpcError | Error)[]): this {
    this.failures.push(...errors);
    return this;
  }

  callsTo(model: string, method?: string): RecordedCall[] {
    return this.calls.filter(
      (call) => call.model === model && (method === undefined || call.method === method),
    );
  }

  async post(path: string, body: JsonRpcRequest, signal: AbortSignal): Promise<unknown> {
    if (signal.aborted) {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    }

    const call = describeCall(path, body);
    this.calls.push(call);

    const failure = this.failures.shift();
    if (failure) {
      if (failure instanceof Error) throw failure;
      return { jsonrpc: "2.0", id: body.id, error: failure };
    }

    for (const handler of this.handlers) {
      if (handler.match(call)) {
        const result = handler.respond(call);
        // A handler may return a fault envelope directly.
        if (isFaultEnvelope(result)) {
          return { jsonrpc: "2.0", id: body.id, error: result.error };
        }
        return { jsonrpc: "2.0", id: body.id, result };
      }
    }

    // An unhandled call is a test bug, not an Odoo error. Fail loudly with
    // enough detail to write the missing handler.
    throw new Error(
      `FakeTransport: no handler for ${call.endpoint ?? `${call.model}.${call.method}`}. ` +
        `Register one with .on({ model, method }, response).`,
    );
  }
}

function isFaultEnvelope(value: unknown): value is { error: JsonRpcError } {
  return typeof value === "object" && value !== null && "error" in value;
}

function describeCall(path: string, body: JsonRpcRequest): RecordedCall {
  const params = body.params as Record<string, unknown>;

  if (path.startsWith("/softspa/api")) {
    return {
      endpoint: path.split("/").pop() as string,
      kwargs: params as Record<string, unknown>,
    };
  }

  if (params.service === "common") {
    return { model: "common", method: params.method as string, args: params.args as unknown[] };
  }

  // execute_kw args: [db, uid, key, model, method, args, kwargs]
  const args = params.args as unknown[];
  const kwargs = (args[6] ?? {}) as Record<string, unknown>;

  return {
    model: args[3] as string,
    method: args[4] as string,
    args: args[5] as unknown[],
    kwargs,
    context: kwargs.context as Record<string, unknown> | undefined,
  };
}

/** Build an Odoo fault envelope for a given Python exception class. */
export function odooFault(name: string, message: string): JsonRpcError {
  return {
    code: 200,
    message: "Odoo Server Error",
    data: {
      name,
      message,
      debug: `Traceback (most recent call last):\n  ...\n${name}: ${message}`,
      exception_type: "internal_error",
    },
  };
}
