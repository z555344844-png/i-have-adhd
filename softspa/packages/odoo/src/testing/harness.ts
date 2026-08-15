import { OdooClient } from "../client";
import { MODELS } from "../schema";
import { FakeTransport } from "./fake-transport";
import * as fixtures from "./fixtures";

/**
 * A client wired to a fully-stocked fake Odoo.
 *
 * Tests that care about one behaviour override just that handler; everything
 * else answers realistically, so a test never fails for a reason unrelated to
 * what it is checking.
 */
export function createTestClient(options: { transport?: FakeTransport } = {}) {
  const transport = options.transport ?? new FakeTransport();

  transport
    .on({ model: "common", method: "login" }, fixtures.UID)
    .on({ model: MODELS.company, method: "search_read" }, (call) => {
      const rows =
        call.context?.lang === "en_US" ? fixtures.companiesEnglish : fixtures.companiesArabic;
      return applyDomain(rows, (call.args?.[0] ?? []) as unknown[]);
    })
    .on({ model: MODELS.partner, method: "read" }, fixtures.partnerGeo)
    .on({ model: MODELS.product, method: "search_read" }, (call) => {
      const english = call.context?.lang === "en_US";
      const rows = english ? fixtures.productsEnglish : fixtures.productsArabic;
      return applyDomain(rows, (call.args?.[0] ?? []) as unknown[], call.context);
    })
    .on({ model: MODELS.appointmentType, method: "read" }, (call) => {
      const ids = ((call.args?.[0] ?? []) as number[]) ?? [];
      return fixtures.appointmentTypes.filter((type) => ids.includes(type.id));
    })
    .on({ model: MODELS.pricelist, method: "search_read" }, fixtures.pricelists)
    .on({ model: MODELS.product, method: "read" }, (call) => {
      const ids = ((call.args?.[0] ?? []) as number[]) ?? [];
      return fixtures.productsArabic
        .filter((product) => ids.includes(product.id))
        .map((product) => ({
          id: product.id,
          list_price: product.list_price,
          // A pricelist in context makes `price` resolve; Riyadh runs a 10%
          // premium in these fixtures so a branch-specific price is visible.
          price: call.context?.company_id === 2 ? product.list_price * 1.1 : product.list_price,
        }));
    });

  const client = new OdooClient({
    url: "https://odoo.test",
    db: "softspa-test",
    username: "integration@softspa.sa",
    apiKey: "test-api-key-000000000000",
    transport,
    // Tests must not actually wait out the backoff.
    sleep: async () => {},
  });

  return { client, transport };
}

/**
 * A deliberately partial Odoo domain evaluator — enough for the filters the
 * repositories actually send (`=`, `!=`, `in`, and a leading `|`).
 *
 * It exists so a test can prove a repository sent the right domain, rather
 * than the fake returning everything regardless and the filter going
 * untested.
 */
function isUnset(value: unknown): boolean {
  return value === false || value === undefined || value === null;
}

/**
 * Odoo returns a many2one as `[id, display_name]` but compares it against a
 * bare id in a domain. A fake that misses this rejects every many2one filter
 * and makes correct production code look broken.
 */
function comparableId(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

function applyDomain<T extends Record<string, unknown>>(
  rows: T[],
  domain: unknown[],
  context?: Record<string, unknown>,
): T[] {
  const leaves = domain.filter((term): term is [string, string, unknown] => Array.isArray(term));
  const hasOr = domain.includes("|");

  let result = rows.filter((row) => {
    const results = leaves.map(([field, operator, value]) => {
      const actual = row[field];
      switch (operator) {
        case "=":
          // Odoo treats `false` and a missing key alike.
          if (value === false) return isUnset(actual);
          return comparableId(actual) === value || actual === value;
        case "!=":
          if (value === false) return !isUnset(actual);
          return comparableId(actual) !== value && actual !== value;
        case "in":
          return (
            Array.isArray(value) && value.some((v) => comparableId(actual) === v || actual === v)
          );
        default:
          return true;
      }
    });

    if (!hasOr) return results.every(Boolean);

    // The only OR the repositories send is the company filter: the last two
    // leaves are the alternatives, everything before is an AND.
    const andPart = results.slice(0, -2).every(Boolean);
    const orPart = results.slice(-2).some(Boolean);
    return andPart && orPart;
  });

  // Company scoping via context, which the product read relies on.
  const companyId = context?.company_id;
  if (typeof companyId === "number") {
    result = result.filter((row) => {
      const rowCompany = row.company_id;
      if (rowCompany === false || rowCompany === undefined) return true;
      return Array.isArray(rowCompany) && rowCompany[0] === companyId;
    });
  }

  return result;
}
