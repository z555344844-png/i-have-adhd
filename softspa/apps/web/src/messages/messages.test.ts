import { describe, expect, it } from "vitest";
import ar from "./ar.json";
import en from "./en.json";

type Json = Record<string, unknown>;

function flatten(obj: Json, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? flatten(value as Json, path)
      : [path];
  });
}

function valuesOf(obj: Json, prefix = ""): [string, string][] {
  return Object.entries(obj).flatMap(([key, value]): [string, string][] => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      return valuesOf(value as Json, path);
    }
    return [[path, String(value)]];
  });
}

const arKeys = flatten(ar as Json).sort();
const enKeys = flatten(en as Json).sort();

describe("message catalogues", () => {
  /**
   * A key present in one locale and missing in the other renders as the raw
   * key path on screen — the classic "home.hero.heading" bug that reaches
   * production because nobody clicked the language switch on that page.
   */
  it("define exactly the same keys in both locales", () => {
    expect(arKeys).toEqual(enKeys);
  });

  it("has no empty strings", () => {
    for (const [locale, catalogue] of [
      ["ar", ar],
      ["en", en],
    ] as const) {
      for (const [path, value] of valuesOf(catalogue as Json)) {
        expect(value.trim(), `${locale}: ${path} is empty`).not.toBe("");
      }
    }
  });

  it("keeps Arabic actually in Arabic", () => {
    // A missed translation usually shows up as English text sitting in the
    // Arabic file. Every Arabic value should contain Arabic script, with a
    // short allowlist for values that are legitimately Latin.
    const latinAllowed = new Set([
      "brand.taglineLockup",
      "locale.switchTo",
      "footer.tagline",
      // A phone-format hint. Rendering it in Arabic-Indic digits would show
      // a format the phone keypad cannot produce.
      "book.form.phonePlaceholder",
      // Apple's brand name. Apple's guidelines require it verbatim, and it
      // is not localised on Arabic iOS either.
      "book.payment.applePay",
    ]);
    const arabicScript = /[؀-ۿ]/;

    for (const [path, value] of valuesOf(ar as Json)) {
      if (latinAllowed.has(path)) continue;
      expect(arabicScript.test(value), `ar: ${path} has no Arabic script — "${value}"`).toBe(true);
    }
  });

  it("carries the brand tagline exactly, in both locales", () => {
    expect((ar as Json).brand).toMatchObject({ taglineLockup: "هدوء حقيقي — Genuine Calm" });
    expect((en as Json).brand).toMatchObject({ taglineLockup: "هدوء حقيقي — Genuine Calm" });
  });

  it("keeps meta descriptions inside what a search result shows", () => {
    // Past ~160 characters Google truncates, and the tail is wasted.
    for (const [locale, catalogue] of [
      ["ar", ar],
      ["en", en],
    ] as const) {
      for (const [path, value] of valuesOf(catalogue as Json)) {
        if (!path.endsWith("meta.description")) continue;
        expect(value.length, `${locale}: ${path} is ${value.length} chars`).toBeLessThanOrEqual(
          160,
        );
      }
    }
  });
});
