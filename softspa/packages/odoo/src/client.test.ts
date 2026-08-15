import { AppError } from "@softspa/core";
import { describe, expect, it, vi } from "vitest";
import { OdooClient } from "./client";
import { MODELS } from "./schema";
import { FakeTransport, odooFault } from "./testing/fake-transport";
import { createTestClient } from "./testing/harness";
import * as fixtures from "./testing/fixtures";

function bareClient(transport: FakeTransport, overrides = {}) {
  return new OdooClient({
    url: "https://odoo.test",
    db: "softspa-test",
    username: "integration@softspa.sa",
    apiKey: "test-api-key-000000000000",
    transport,
    sleep: async () => {},
    ...overrides,
  });
}

describe("authentication", () => {
  it("logs in once and reuses the uid", async () => {
    const transport = new FakeTransport()
      .on({ model: "common", method: "login" }, fixtures.UID)
      .on({ model: MODELS.company, method: "search_read" }, []);
    const client = bareClient(transport);

    await client.searchRead(MODELS.company, [], ["id"]);
    await client.searchRead(MODELS.company, [], ["id"]);

    expect(transport.callsTo("common", "login")).toHaveLength(1);
  });

  it("shares one login across concurrent callers", async () => {
    // A cold start fans out to several catalogue reads at once. Six parallel
    // logins against Odoo's rate-limited login path is a bad first impression.
    const transport = new FakeTransport()
      .on({ model: "common", method: "login" }, fixtures.UID)
      .on({ model: MODELS.company, method: "search_read" }, []);
    const client = bareClient(transport);

    await Promise.all([
      client.searchRead(MODELS.company, [], ["id"]),
      client.searchRead(MODELS.company, [], ["id"]),
      client.searchRead(MODELS.company, [], ["id"]),
    ]);

    expect(transport.callsTo("common", "login")).toHaveLength(1);
  });

  it("treats a `false` login result as bad credentials, not as success", async () => {
    // Odoo returns false rather than raising. A client that only checks for
    // an error member would carry `false` forward as the uid.
    const transport = new FakeTransport().on({ model: "common", method: "login" }, false);
    const client = bareClient(transport);

    await expect(client.authenticate()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("re-authenticates once when Odoo rejects an established session", async () => {
    // Odoo restarts and forgets the session; without this the process fails
    // every request from then on.
    const transport = new FakeTransport()
      .on({ model: "common", method: "login" }, fixtures.UID)
      .on({ model: MODELS.company, method: "search_read" }, []);
    const client = bareClient(transport);

    await client.searchRead(MODELS.company, [], ["id"]);

    transport.failNext(odooFault("odoo.exceptions.AccessDenied", "Session expired"));
    await client.searchRead(MODELS.company, [], ["id"]);

    expect(transport.callsTo("common", "login")).toHaveLength(2);
  });
});

describe("error handling", () => {
  it("treats an error inside a 200 response as a failure", async () => {
    // The defining quirk of Odoo's JSON-RPC: application errors arrive with
    // HTTP 200. Checking response.ok is not enough.
    const transport = new FakeTransport().on({ model: "common", method: "login" }, fixtures.UID).on(
      { model: MODELS.product, method: "search_read" },
      {
        error: odooFault("odoo.exceptions.UserError", "Nope"),
      },
    );

    await expect(
      bareClient(transport).searchRead(MODELS.product, [], ["id"]),
    ).rejects.toBeInstanceOf(AppError);
  });

  it.each([
    ["odoo.exceptions.AccessError", "FORBIDDEN"],
    ["odoo.exceptions.MissingError", "NOT_FOUND"],
    ["odoo.exceptions.ValidationError", "ODOO_REJECTED"],
    ["odoo.exceptions.UserError", "ODOO_REJECTED"],
  ])("maps %s to %s", async (exception, expected) => {
    const transport = new FakeTransport().on({ model: "common", method: "login" }, fixtures.UID).on(
      { model: MODELS.product, method: "search_read" },
      {
        error: odooFault(exception, "boom"),
      },
    );

    await expect(
      bareClient(transport).searchRead(MODELS.product, [], ["id"]),
    ).rejects.toMatchObject({ code: expected });
  });

  it("never puts an Odoo traceback in the customer-facing message", async () => {
    const transport = new FakeTransport().on({ model: "common", method: "login" }, fixtures.UID).on(
      { model: MODELS.product, method: "search_read" },
      {
        error: odooFault("odoo.exceptions.UserError", "psycopg2 relation does not exist"),
      },
    );

    try {
      await bareClient(transport).searchRead(MODELS.product, [], ["id"]);
      expect.unreachable();
    } catch (error) {
      const appError = error as AppError;
      expect(appError.customerMessage("ar")).not.toContain("psycopg2");
      expect(appError.customerMessage("en")).not.toContain("psycopg2");
      // The detail is still there for the logs.
      expect(appError.message).toContain("psycopg2");
    }
  });

  it("rejects an HTML body, which is what a login page looks like", async () => {
    const transport = new FakeTransport();
    transport.post = async () => {
      throw new AppError("ODOO_UNAVAILABLE", { detail: "non-JSON body", retryable: true });
    };

    await expect(bareClient(transport).authenticate()).rejects.toMatchObject({
      code: "ODOO_UNAVAILABLE",
    });
  });
});

describe("retries", () => {
  /**
   * Authenticate before queueing failures. `failNext` is consumed by the very
   * next POST, and the login is a POST — without this the tests would assert
   * on login retries while claiming to test the read.
   */
  async function readyClient(transport: FakeTransport, overrides = {}) {
    const client = bareClient(transport, overrides);
    await client.authenticate();
    return client;
  }

  it("retries a serialisation failure and succeeds", async () => {
    // Two customers confirming the same slot produce this. It is the one
    // Odoo fault worth retrying.
    const transport = new FakeTransport()
      .on({ model: "common", method: "login" }, fixtures.UID)
      .on({ model: MODELS.company, method: "search_read" }, fixtures.companiesArabic);
    const client = await readyClient(transport);

    transport.failNext(
      odooFault("psycopg2.errors.SerializationFailure", "could not serialize access"),
    );

    const result = await client.searchRead(MODELS.company, [], ["id"]);
    expect(result).toHaveLength(3);
    expect(transport.callsTo(MODELS.company, "search_read")).toHaveLength(2);
  });

  it("does not retry a UserError", async () => {
    // Retrying a business rejection just produces the same rejection, three
    // times as slowly.
    const transport = new FakeTransport().on({ model: "common", method: "login" }, fixtures.UID);
    const client = await readyClient(transport);

    transport.failNext(
      odooFault("odoo.exceptions.UserError", "This slot is closed"),
      odooFault("odoo.exceptions.UserError", "This slot is closed"),
    );

    await expect(client.searchRead(MODELS.company, [], ["id"])).rejects.toMatchObject({
      code: "ODOO_REJECTED",
    });

    expect(transport.callsTo(MODELS.company, "search_read")).toHaveLength(1);
  });

  it("gives up after the configured number of attempts", async () => {
    const transport = new FakeTransport().on({ model: "common", method: "login" }, fixtures.UID);
    const client = await readyClient(transport, { maxAttempts: 3 });

    transport.failNext(
      ...Array.from({ length: 5 }, () =>
        odooFault("psycopg2.errors.SerializationFailure", "conflict"),
      ),
    );

    await expect(client.searchRead(MODELS.company, [], ["id"])).rejects.toBeInstanceOf(AppError);
    expect(transport.callsTo(MODELS.company, "search_read")).toHaveLength(3);
  });

  it("backs off between attempts instead of hammering", async () => {
    // Typed with the parameter so the assertion below can read it.
    const sleep = vi.fn(async (_ms: number) => {});
    const transport = new FakeTransport()
      .on({ model: "common", method: "login" }, fixtures.UID)
      .on({ model: MODELS.company, method: "search_read" }, []);
    const client = await readyClient(transport, { sleep });

    transport.failNext(odooFault("psycopg2.errors.SerializationFailure", "conflict"));
    await client.searchRead(MODELS.company, [], ["id"]);

    expect(sleep).toHaveBeenCalledOnce();
    expect(sleep.mock.calls[0]?.[0]).toBeGreaterThanOrEqual(200);
  });
});

describe("readBilingual", () => {
  it("reads both languages and keys them by id", async () => {
    const { client, transport } = createTestClient();

    const { ar, en } = await client.readBilingual(MODELS.company, [], ["id", "name"]);

    expect(ar.get(1)).toMatchObject({ name: "سوفت سبا — المدينة المنورة" });
    expect(en.get(1)).toMatchObject({ name: "Soft Spa — Al-Madinah" });

    const langs = transport
      .callsTo(MODELS.company, "search_read")
      .map((call) => call.context?.lang);
    expect(langs).toEqual(expect.arrayContaining(["ar_001", "en_US"]));
  });

  it("uses the configured Arabic language code", async () => {
    // A database with ar_SA installed instead of ar_001 silently returns
    // untranslated source terms, which looks like missing translations
    // rather than a misconfiguration.
    const transport = new FakeTransport()
      .on({ model: "common", method: "login" }, fixtures.UID)
      .on({ model: MODELS.company, method: "search_read" }, []);

    await bareClient(transport, { languages: { ar: "ar_SA", en: "en_GB" } }).readBilingual(
      MODELS.company,
      [],
      ["id"],
    );

    const langs = transport
      .callsTo(MODELS.company, "search_read")
      .map((call) => call.context?.lang);
    expect(langs).toEqual(expect.arrayContaining(["ar_SA", "en_GB"]));
  });
});
