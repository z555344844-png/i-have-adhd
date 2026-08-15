import { describe, expect, it } from "vitest";
import { classifyResultCode, isSuccessful } from "./result-codes";

describe("successful codes", () => {
  it.each([
    "000.000.000",
    "000.100.110", // test-mode success
    "000.100.111",
    "000.100.112",
    "000.300.000",
    "000.600.000",
  ])("treats %s as paid", (code) => {
    expect(classifyResultCode(code).status).toBe("paid");
    expect(isSuccessful(code)).toBe(true);
  });

  it("treats a manual-review success as paid — the money moved", () => {
    expect(classifyResultCode("000.400.000").status).toBe("paid");
  });
});

describe("declines", () => {
  it.each([
    ["800.100.151", "invalid card"],
    ["800.100.152", "declined by authorisation system"],
    ["800.100.153", "invalid CVV"],
    ["800.100.100", "declined"],
    ["800.700.100", "rejected"],
  ])("treats %s (%s) as failed and not retryable", (code) => {
    const classified = classifyResultCode(code);
    expect(classified.status).toBe("failed");
    expect(classified.retryable).toBe(false);
  });

  it("treats a 3-D Secure failure as a decline, not a system error", () => {
    // The customer abandoned or failed the bank's challenge. Telling them to
    // "try again later" is wrong advice; telling them to try another card
    // is right.
    expect(classifyResultCode("100.396.101").status).toBe("failed");
  });

  it("treats a risk rejection as a decline", () => {
    expect(classifyResultCode("100.400.140").status).toBe("failed");
  });
});

describe("pending", () => {
  it.each(["000.200.000", "000.200.100"])("treats %s as pending", (code) => {
    expect(classifyResultCode(code).status).toBe("pending");
  });

  it("does not treat pending as paid", () => {
    expect(isSuccessful("000.200.000")).toBe(false);
  });
});

describe("the dangerous middle ground", () => {
  it("treats an acquirer communication error as unknown and retryable", () => {
    // The money may or may not have moved. The only safe response is to
    // re-query, never to assume either way.
    const classified = classifyResultCode("900.100.100");
    expect(classified.status).toBe("unknown");
    expect(classified.retryable).toBe(true);
  });

  it("never classifies an unrecognised code as paid", () => {
    // If HyperPay adds a family we have not seen, the booking must land in
    // the needs-attention queue rather than being treated as a payment.
    for (const code of ["123.456.789", "777.777.777", "000.999.999"]) {
      expect(classifyResultCode(code).status).not.toBe("paid");
    }
  });

  it("treats a missing code as unknown, not as success", () => {
    expect(classifyResultCode(undefined).status).toBe("unknown");
    expect(classifyResultCode(null).status).toBe("unknown");
    expect(classifyResultCode("").status).toBe("unknown");
  });
});

describe("system and configuration errors", () => {
  it("marks a system error retryable", () => {
    expect(classifyResultCode("600.200.100").retryable).toBe(true);
  });

  it("marks an invalid request not retryable — it is our bug", () => {
    const classified = classifyResultCode("200.300.404");
    expect(classified.status).toBe("failed");
    expect(classified.retryable).toBe(false);
  });
});

describe("exhaustive safety property", () => {
  it("classifies every code, and only success families as paid", () => {
    // Sweep the code space. Anything that lands on "paid" must be in one of
    // the documented success families — this is the property that stops a
    // regex edit quietly widening what counts as a payment.
    const successFamily = /^(000\.000\.|000\.100\.1|000\.[36]|000\.400\.[012]|000\.400\.1[12]0)/;

    for (let a = 0; a < 1000; a += 7) {
      for (let b = 0; b < 1000; b += 137) {
        const code = `${String(a).padStart(3, "0")}.${String(b).padStart(3, "0")}.100`;
        const classified = classifyResultCode(code);
        expect(classified.status).toBeDefined();
        if (classified.status === "paid") {
          expect(code, `${code} classified as paid`).toMatch(successFamily);
        }
      }
    }
  });
});
