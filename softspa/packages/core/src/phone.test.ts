import { describe, expect, it } from "vitest";
import {
  PhoneError,
  formatSaudiPhone,
  isValidSaudiPhone,
  maskPhone,
  normalizeSaudiPhone,
} from "./phone.js";

describe("normalizeSaudiPhone", () => {
  const canonical = "966501234567";

  it.each([
    ["0501234567", "national with trunk zero"],
    ["501234567", "bare national"],
    ["966501234567", "country code, no plus"],
    ["+966501234567", "E.164"],
    ["00966501234567", "international prefix"],
    ["+966 50 123 4567", "spaced"],
    ["+966-50-123-4567", "hyphenated"],
    ["(966) 50 123 4567", "parenthesised"],
    ["9660501234567", "country code plus trunk zero"],
    ["٠٥٠١٢٣٤٥٦٧", "Arabic-Indic digits"],
    ["+٩٦٦٥٠١٢٣٤٥٦٧", "Arabic-Indic with country code"],
  ])("normalizes %s (%s) to canonical form", (input) => {
    expect(normalizeSaudiPhone(input)).toBe(canonical);
  });

  it("is idempotent", () => {
    expect(normalizeSaudiPhone(normalizeSaudiPhone("0501234567"))).toBe(canonical);
  });

  it.each([
    ["", "empty"],
    ["   ", "whitespace"],
    ["0401234567", "not a mobile prefix"],
    ["050123456", "too short"],
    ["05012345678", "too long"],
    ["+971501234567", "not Saudi"],
    ["05012a4567", "letters"],
  ])("rejects %s (%s)", (input) => {
    expect(() => normalizeSaudiPhone(input)).toThrow(PhoneError);
    expect(isValidSaudiPhone(input)).toBe(false);
  });

  it("accepts every Saudi mobile prefix in use", () => {
    for (const prefix of ["50", "53", "54", "55", "56", "57", "58", "59", "51"]) {
      expect(isValidSaudiPhone(`0${prefix}1234567`)).toBe(true);
    }
  });
});

describe("formatSaudiPhone", () => {
  it("renders the display form", () => {
    expect(formatSaudiPhone("966501234567")).toBe("+966 50 123 4567");
    expect(formatSaudiPhone("0501234567")).toBe("+966 50 123 4567");
  });
});

describe("maskPhone", () => {
  it("keeps only the last four digits", () => {
    expect(maskPhone("966501234567")).toBe("********4567");
  });

  it("never leaks a short value", () => {
    expect(maskPhone("12")).toBe("***");
  });
});
