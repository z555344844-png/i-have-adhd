import { MoneyError } from "@softspa/core";
import { describe, expect, it } from "vitest";
import { amountsMatch, gatewayAmountToHalalas, halalasToGatewayAmount } from "./amounts";

describe("halalasToGatewayAmount", () => {
  it.each([
    [0, "0.00"],
    [1, "0.01"],
    [10, "0.10"],
    [100, "1.00"],
    [35_000, "350.00"],
    [34_999, "349.99"],
    [1_000_000, "10000.00"],
  ])("formats %d halalas as %s", (halalas, expected) => {
    expect(halalasToGatewayAmount(halalas)).toBe(expected);
  });

  it("always emits exactly two decimals", () => {
    // HyperPay rejects an amount that is not two decimal places.
    for (let halalas = 0; halalas < 500; halalas += 7) {
      expect(halalasToGatewayAmount(halalas)).toMatch(/^\d+\.\d{2}$/);
    }
  });

  it("never produces exponential notation for a large amount", () => {
    // 100 million riyals. Well past where a naive float formatter switches
    // to exponential notation, which HyperPay rejects outright.
    expect(halalasToGatewayAmount(10_000_000_000)).toBe("100000000.00");
    expect(halalasToGatewayAmount(10_000_000_000)).not.toContain("e");
  });

  it("refuses a float, which is how a halala goes missing", () => {
    expect(() => halalasToGatewayAmount(350.5)).toThrow(MoneyError);
  });

  it("refuses a negative amount", () => {
    expect(() => halalasToGatewayAmount(-100)).toThrow(MoneyError);
  });
});

describe("gatewayAmountToHalalas", () => {
  it.each([
    ["350.00", 35_000],
    ["349.99", 34_999],
    ["0.01", 1],
    ["0.1", 10],
    ["1000", 100_000],
  ])("parses %s as %d halalas", (amount, expected) => {
    expect(gatewayAmountToHalalas(amount)).toBe(expected);
  });

  it("round-trips every amount exactly", () => {
    for (let halalas = 0; halalas < 20_000; halalas += 13) {
      expect(gatewayAmountToHalalas(halalasToGatewayAmount(halalas))).toBe(halalas);
    }
  });

  it("accepts a JSON number as well as a string", () => {
    expect(gatewayAmountToHalalas(350)).toBe(35_000);
    expect(gatewayAmountToHalalas(349.99)).toBe(34_999);
  });

  it.each(["3.5e2", "350,00", "abc", "", "-350.00", "350.005"])(
    "rejects %s rather than coercing it",
    (input) => {
      // A gateway that starts sending a new format should break loudly, not
      // silently become 3 halalas.
      expect(() => gatewayAmountToHalalas(input)).toThrow(MoneyError);
    },
  );
});

describe("amountsMatch", () => {
  it("requires exact equality", () => {
    expect(amountsMatch(35_000, 35_000)).toBe(true);
    // A partial capture must never pass as full payment.
    expect(amountsMatch(35_000, 34_999)).toBe(false);
    expect(amountsMatch(35_000, 30_000)).toBe(false);
  });

  it("treats a missing amount as a mismatch", () => {
    // An unparseable gateway amount arrives as null. Treating that as a
    // match would accept a payment we cannot verify.
    expect(amountsMatch(35_000, null)).toBe(false);
  });
});
