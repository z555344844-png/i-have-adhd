import { describe, expect, it } from "vitest";
import { SoftSpaAddonClient } from "./addon";
import { FakeTransport, odooFault } from "./testing/fake-transport";
import * as fixtures from "./testing/fixtures";

function addonClient(transport: FakeTransport) {
  return new SoftSpaAddonClient({
    url: "https://odoo.test",
    addonKey: "addon-key-000000000000000000000000",
    transport,
  });
}

describe("slots", () => {
  it("converts Odoo's naive datetimes to UTC ISO", async () => {
    // Odoo returns "2026-08-16 07:00:00" with no timezone marker, always UTC.
    // Read as local time by a Riyadh server this is off by three hours, and
    // the resulting grid looks entirely reasonable.
    const transport = new FakeTransport().on({ endpoint: "slots" }, fixtures.addonSlots);

    const slots = await addonClient(transport).slots({
      branchId: 1,
      serviceId: 101,
      fromDate: "2026-08-16",
      toDate: "2026-08-17",
    });

    expect(slots[0]).toMatchObject({
      startsAt: "2026-08-16T07:00:00.000Z",
      endsAt: "2026-08-16T08:00:00.000Z",
    });
  });

  it("drops fully-booked slots rather than offering an untakeable time", async () => {
    const transport = new FakeTransport().on({ endpoint: "slots" }, fixtures.addonSlots);

    const slots = await addonClient(transport).slots({
      branchId: 1,
      serviceId: 101,
      fromDate: "2026-08-16",
      toDate: "2026-08-17",
    });

    expect(slots).toHaveLength(3);
    expect(slots.every((slot) => slot.capacityRemaining > 0)).toBe(true);
  });

  it("passes the branch and service through to the addon", async () => {
    const transport = new FakeTransport().on({ endpoint: "slots" }, fixtures.addonSlots);
    await addonClient(transport).slots({
      branchId: 2,
      serviceId: 104,
      fromDate: "2026-08-16",
      toDate: "2026-08-20",
    });

    expect(transport.calls[0]?.kwargs).toMatchObject({
      branch_id: 2,
      service_id: 104,
      from_date: "2026-08-16",
      to_date: "2026-08-20",
    });
  });
});

describe("holdSlot", () => {
  it("returns a token, an expiry and the price in halalas", async () => {
    const transport = new FakeTransport().on({ endpoint: "hold_slot" }, fixtures.addonHold);

    const hold = await addonClient(transport).holdSlot({
      branchId: 1,
      serviceId: 101,
      startsAt: "2026-08-16T07:00:00.000Z",
      idempotencyKey: "idem-1",
    });

    expect(hold).toMatchObject({
      holdToken: "hold_01JQZ8W7K5N2M4P6R8T0V2X4Y6",
      expiresAt: "2026-08-15T07:10:00.000Z",
      priceHalalas: 35_000,
      durationMinutes: 60,
    });
    expect(Number.isInteger(hold.priceHalalas)).toBe(true);
  });

  it("surfaces a taken slot as SLOT_UNAVAILABLE, not as an incident", async () => {
    // Two customers reaching for the same 7pm Thursday is normal operation.
    // It must not page anyone, and the customer must be offered another time.
    const transport = new FakeTransport().on(
      { endpoint: "hold_slot" },
      {
        error: odooFault("odoo.exceptions.UserError", "SOFTSPA_SLOT_UNAVAILABLE taken"),
      },
    );

    await expect(
      addonClient(transport).holdSlot({
        branchId: 1,
        serviceId: 101,
        startsAt: "2026-08-16T07:00:00.000Z",
        idempotencyKey: "idem-1",
      }),
    ).rejects.toMatchObject({ code: "SLOT_UNAVAILABLE", retryable: false });
  });

  it("gives the customer the message in their own language", async () => {
    const transport = new FakeTransport().on(
      { endpoint: "hold_slot" },
      {
        error: odooFault("odoo.exceptions.UserError", "SOFTSPA_SLOT_UNAVAILABLE taken"),
      },
    );

    try {
      await addonClient(transport).holdSlot({
        branchId: 1,
        serviceId: 101,
        startsAt: "2026-08-16T07:00:00.000Z",
        idempotencyKey: "idem-1",
      });
      expect.unreachable();
    } catch (error) {
      const message = (error as { customerMessage: (l: "ar") => string }).customerMessage("ar");
      expect(message).toContain("لم يعد متاحاً");
      expect(message).not.toContain("SOFTSPA_");
    }
  });

  it("sends the key as a header, never in the URL", async () => {
    // Odoo logs full request URLs. A secret in a query string ends up in the
    // server log and in every proxy along the way.
    const transport = new FakeTransport().on({ endpoint: "hold_slot" }, fixtures.addonHold);
    await addonClient(transport).holdSlot({
      branchId: 1,
      serviceId: 101,
      startsAt: "2026-08-16T07:00:00.000Z",
      idempotencyKey: "idem-1",
    });

    const serialised = JSON.stringify(transport.calls);
    expect(serialised).not.toContain("addon-key-");
  });
});

describe("confirmBooking", () => {
  const request = {
    holdToken: "hold_01JQZ8W7K5N2M4P6R8T0V2X4Y6",
    idempotencyKey: "idem-1",
    customer: {
      name: "نورة",
      phone: "966501234567",
      locale: "ar" as const,
      marketingConsent: true,
    },
    quotedPriceHalalas: 35_000,
    paymentMethod: "on_arrival" as const,
  };

  it("returns the appointment as Odoo created it", async () => {
    const transport = new FakeTransport().on(
      { endpoint: "confirm_booking" },
      fixtures.addonBooking,
    );

    const booking = await addonClient(transport).confirmBooking(request);

    expect(booking).toMatchObject({
      odooEventId: 5001,
      reference: "SS-2026-000123",
      startsAt: "2026-08-16T07:00:00.000Z",
      status: "confirmed",
      priceHalalas: 35_000,
      odooPartnerId: 908,
    });
  });

  it("sends the quoted price as an integer for exact comparison", async () => {
    // Comparing floats across a JSON boundary rejects bookings over
    // differences that do not exist.
    const transport = new FakeTransport().on(
      { endpoint: "confirm_booking" },
      fixtures.addonBooking,
    );
    await addonClient(transport).confirmBooking(request);

    const sent = transport.calls[0]?.kwargs as Record<string, unknown>;
    expect(sent.quoted_price_halalas).toBe(35_000);
    expect(Number.isInteger(sent.quoted_price_halalas)).toBe(true);
  });

  it("rejects a booking whose price moved while the customer was deciding", async () => {
    const transport = new FakeTransport().on(
      { endpoint: "confirm_booking" },
      {
        error: odooFault("odoo.exceptions.UserError", "SOFTSPA_PRICE_CHANGED 350 -> 380"),
      },
    );

    await expect(addonClient(transport).confirmBooking(request)).rejects.toMatchObject({
      code: "PRICE_CHANGED",
    });
  });

  it("surfaces an expired hold distinctly from a taken slot", async () => {
    // The customer needs different advice in each case: pick again versus
    // pick a different time.
    const transport = new FakeTransport().on(
      { endpoint: "confirm_booking" },
      {
        error: odooFault("odoo.exceptions.UserError", "SOFTSPA_HOLD_EXPIRED"),
      },
    );

    await expect(addonClient(transport).confirmBooking(request)).rejects.toMatchObject({
      code: "SLOT_HOLD_EXPIRED",
    });
  });

  it("carries marketing attribution onto the booking", async () => {
    const transport = new FakeTransport().on(
      { endpoint: "confirm_booking" },
      fixtures.addonBooking,
    );
    await addonClient(transport).confirmBooking({
      ...request,
      attribution: { source: "snapchat", campaign: "summer" },
    });

    expect(transport.calls[0]?.kwargs).toMatchObject({
      source: "snapchat",
      campaign: "summer",
    });
  });

  it("does not retry — a repeated confirm could book twice", async () => {
    // The addon is idempotent, but the client must not depend on that for
    // correctness. A timeout is ambiguous: the booking may have succeeded.
    const transport = new FakeTransport().on(
      { endpoint: "confirm_booking" },
      {
        error: odooFault("psycopg2.errors.SerializationFailure", "conflict"),
      },
    );

    await expect(addonClient(transport).confirmBooking(request)).rejects.toBeDefined();
    expect(transport.calls).toHaveLength(1);
  });
});

describe("network failures", () => {
  it("reports a timeout as retryable and unavailable", async () => {
    const transport = new FakeTransport();
    transport.post = async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    };

    await expect(
      addonClient(transport).slots({
        branchId: 1,
        serviceId: 101,
        fromDate: "2026-08-16",
        toDate: "2026-08-17",
      }),
    ).rejects.toMatchObject({ code: "ODOO_UNAVAILABLE", retryable: true });
  });
});
