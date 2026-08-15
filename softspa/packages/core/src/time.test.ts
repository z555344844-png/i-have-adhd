import { describe, expect, it } from "vitest";
import {
  addMinutes,
  formatDuration,
  formatNumber,
  isoToOdooDatetime,
  minutesBetween,
  odooDatetimeToIso,
  riyadhDateKey,
} from "./time";

describe("odooDatetimeToIso", () => {
  it("treats Odoo's naive datetimes as UTC", () => {
    // This is the three-hour booking bug in one assertion: 07:30 in Odoo is
    // 10:30 in Riyadh, not 07:30 local.
    expect(odooDatetimeToIso("2026-08-15 07:30:00")).toBe("2026-08-15T07:30:00.000Z");
  });

  it("accepts the ISO-separated variant Odoo sometimes returns", () => {
    expect(odooDatetimeToIso("2026-08-15T07:30:00")).toBe("2026-08-15T07:30:00.000Z");
  });

  it("round-trips back to Odoo's format", () => {
    const iso = odooDatetimeToIso("2026-08-15 07:30:00");
    expect(isoToOdooDatetime(iso)).toBe("2026-08-15 07:30:00");
  });

  it("rejects anything it doesn't recognise rather than guessing", () => {
    expect(() => odooDatetimeToIso("15/08/2026 07:30")).toThrow(TypeError);
    expect(() => odooDatetimeToIso("")).toThrow(TypeError);
  });
});

describe("riyadhDateKey", () => {
  it("groups by the Riyadh day, not the UTC day", () => {
    // 22:00 UTC on the 14th is 01:00 on the 15th in Riyadh. A daily revenue
    // report that used the UTC date would file this booking on the wrong day.
    expect(riyadhDateKey("2026-08-14T22:00:00.000Z")).toBe("2026-08-15");
    expect(riyadhDateKey("2026-08-14T20:59:00.000Z")).toBe("2026-08-14");
  });
});

describe("interval helpers", () => {
  it("adds minutes and measures gaps", () => {
    const start = "2026-08-15T07:30:00.000Z";
    const end = addMinutes(start, 90);
    expect(end).toBe("2026-08-15T09:00:00.000Z");
    expect(minutesBetween(start, end)).toBe(90);
  });
});

describe("formatNumber", () => {
  it("uses Arabic-Indic digits for ar-SA", () => {
    expect(formatNumber(45, "ar")).toBe("٤٥");
    expect(formatNumber(45, "en")).toBe("45");
  });
});

describe("formatDuration", () => {
  it("uses correct Arabic number agreement", () => {
    expect(formatDuration(60, "ar")).toBe("ساعة");
    expect(formatDuration(120, "ar")).toBe("ساعتان");
    expect(formatDuration(180, "ar")).toBe("٣ ساعات");
    expect(formatDuration(90, "ar")).toBe("ساعة و٣٠ دقيقة");
    expect(formatDuration(45, "ar")).toBe("٤٥ دقيقة");
  });

  it("never mixes numeral systems with a price on the same card", () => {
    // A duration rendered with Latin digits next to an Arabic-Indic price is
    // the inconsistency this guards against.
    const latinDigits = /[0-9]/;
    for (const minutes of [30, 45, 60, 90, 120, 150, 180]) {
      expect(latinDigits.test(formatDuration(minutes, "ar")), `${minutes} min`).toBe(false);
    }
  });

  it("formats English compactly", () => {
    expect(formatDuration(90, "en")).toBe("1 hr 30 min");
    expect(formatDuration(60, "en")).toBe("1 hr");
    expect(formatDuration(45, "en")).toBe("45 min");
  });

  it("rejects negative durations", () => {
    expect(() => formatDuration(-1, "en")).toThrow(TypeError);
  });
});
