import { describe, expect, it } from "vitest";
import {
  MoneyError,
  addHalalas,
  addVatExclusive,
  formatMoney,
  halalasToSar,
  multiplyHalalas,
  sarToHalalas,
  splitVatInclusive,
  subtractHalalas,
} from "./money.js";

describe("sarToHalalas", () => {
  it("converts whole and fractional riyals", () => {
    expect(sarToHalalas(0)).toBe(0);
    expect(sarToHalalas(1)).toBe(100);
    expect(sarToHalalas(349.5)).toBe(34950);
  });

  it("survives the float values Odoo actually returns", () => {
    // Odoo sends JSON floats. 1.1 * 100 is 110.00000000000001 in IEEE-754;
    // truncating instead of rounding would lose a halala on every read.
    expect(sarToHalalas(1.1)).toBe(110);
    expect(sarToHalalas(2.675)).toBe(268);
    expect(sarToHalalas(1234.56)).toBe(123456);
  });

  it("rounds half away from zero, not toward even", () => {
    expect(sarToHalalas(0.005)).toBe(1);
    expect(sarToHalalas(-0.005)).toBe(-1);
  });

  it("rejects non-finite input", () => {
    expect(() => sarToHalalas(Number.NaN)).toThrow(MoneyError);
    expect(() => sarToHalalas(Number.POSITIVE_INFINITY)).toThrow(MoneyError);
  });
});

describe("halalas arithmetic", () => {
  it("adds and subtracts exactly", () => {
    expect(addHalalas(34950, 12000, 1)).toBe(46951);
    expect(subtractHalalas(46951, 12000)).toBe(34951);
  });

  it("multiplies by whole quantities only", () => {
    expect(multiplyHalalas(34950, 3)).toBe(104850);
    expect(multiplyHalalas(34950, 0)).toBe(0);
    expect(() => multiplyHalalas(34950, 1.5)).toThrow(MoneyError);
    expect(() => multiplyHalalas(34950, -1)).toThrow(MoneyError);
  });

  it("refuses fractional amounts outright", () => {
    expect(() => addHalalas(100.5, 1)).toThrow(MoneyError);
    expect(() => halalasToSar(10.5)).toThrow(MoneyError);
  });
});

describe("VAT", () => {
  it("splits a VAT-inclusive price so the parts reconstruct the whole", () => {
    // A 350.00 SAR treatment displayed inclusive of 15% VAT.
    const { net, vat, gross } = splitVatInclusive(35000);
    expect(net).toBe(30435);
    expect(vat).toBe(4565);
    expect(net + vat).toBe(gross);
  });

  it("never loses a halala across a range of prices", () => {
    for (let gross = 1; gross <= 5000; gross += 7) {
      const parts = splitVatInclusive(gross);
      expect(parts.net + parts.vat).toBe(gross);
      expect(Number.isInteger(parts.net)).toBe(true);
      expect(Number.isInteger(parts.vat)).toBe(true);
    }
  });

  it("adds VAT to an exclusive net", () => {
    const { net, vat, gross } = addVatExclusive(30000);
    expect(net).toBe(30000);
    expect(vat).toBe(4500);
    expect(gross).toBe(34500);
  });
});

describe("formatMoney", () => {
  it("renders SAR in both locales", () => {
    const ar = formatMoney(35000, "ar");
    const en = formatMoney(35000, "en");
    // Don't assert on exact ICU output — it moves between Node/ICU versions.
    // Assert the parts that matter to a customer.
    expect(ar).toMatch(/٣٥٠|350/);
    expect(en).toMatch(/350\.00/);
    expect(en).toMatch(/SAR|﷼/);
  });
});
