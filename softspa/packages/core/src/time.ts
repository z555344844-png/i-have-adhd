/**
 * Every timestamp in the platform is stored and transported as UTC ISO-8601.
 * Every timestamp shown to a human is rendered in Asia/Riyadh.
 *
 * Slot arithmetic deliberately does NOT live here — Odoo generates slots from
 * each branch's `resource.calendar`, and duplicating that logic in JavaScript
 * would create a second, quietly diverging opinion about when a branch is
 * open. These helpers format and compare; they never decide availability.
 */

import { localeTag, type Locale } from "./locale";

export const SPA_TIMEZONE = "Asia/Riyadh";

/**
 * Riyadh is UTC+3 with no daylight saving, but we still go through the
 * Intl timezone database rather than hardcoding +3 — if that ever changes,
 * or a branch opens outside the Kingdom, this keeps working.
 */
export function formatDateTime(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(localeTag[locale], {
    timeZone: SPA_TIMEZONE,
    dateStyle: "full",
    timeStyle: "short",
  }).format(parseIso(iso));
}

export function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(localeTag[locale], {
    timeZone: SPA_TIMEZONE,
    dateStyle: "long",
  }).format(parseIso(iso));
}

export function formatTime(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(localeTag[locale], {
    timeZone: SPA_TIMEZONE,
    timeStyle: "short",
  }).format(parseIso(iso));
}

/** `2026-08-15` in Riyadh terms — the key a daily report is grouped by. */
export function riyadhDateKey(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SPA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parseIso(iso));
  return parts;
}

export function parseIso(iso: string): Date {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`Invalid ISO timestamp: ${iso}`);
  }
  return date;
}

/**
 * Odoo returns naive datetime strings (`2026-08-15 07:30:00`) that are always
 * UTC, with no timezone marker. Reading one as local time is the classic
 * three-hour booking bug, so every Odoo datetime goes through here.
 */
export function odooDatetimeToIso(odooValue: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(odooValue.trim());
  if (!match) {
    throw new TypeError(`Unrecognised Odoo datetime: ${odooValue}`);
  }
  const [, y, mo, d, h, mi, s] = match;
  return `${y}-${mo}-${d}T${h}:${mi}:${s}.000Z`;
}

/** The inverse — what Odoo expects when we write a datetime back. */
export function isoToOdooDatetime(iso: string): string {
  return parseIso(iso).toISOString().slice(0, 19).replace("T", " ");
}

export function addMinutes(iso: string, minutes: number): string {
  return new Date(parseIso(iso).getTime() + minutes * 60_000).toISOString();
}

export function minutesBetween(startIso: string, endIso: string): number {
  return Math.round((parseIso(endIso).getTime() - parseIso(startIso).getTime()) / 60_000);
}

/**
 * Format a number for display in the given locale.
 *
 * `ar-SA` renders Arabic-Indic digits (٤٥), which is what `formatMoney` also
 * produces. Any Arabic string that interpolates a raw JS number instead will
 * sit next to a price in a different numeral system — "٤٢٠٫٠٠ ر.س." beside
 * "ساعة و30 دقيقة" — which looks like a bug to a Saudi reader because it is.
 */
export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(localeTag[locale]).format(value);
}

/** `ساعة و٣٠ دقيقة` / `1 hr 30 min` — service durations on the booking screen. */
export function formatDuration(minutes: number, locale: Locale): string {
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new TypeError(`Duration must be a non-negative number of minutes`);
  }
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);

  if (locale === "ar") {
    const parts: string[] = [];
    // Arabic number agreement: 1 and 2 have their own forms, 3–10 take the
    // plural, and the numeral is dropped entirely for 1 and 2.
    if (hours === 1) parts.push("ساعة");
    else if (hours === 2) parts.push("ساعتان");
    else if (hours > 2) parts.push(`${formatNumber(hours, "ar")} ساعات`);
    if (mins > 0) parts.push(`${formatNumber(mins, "ar")} دقيقة`);
    return parts.length > 0 ? parts.join(" و") : `${formatNumber(0, "ar")} دقيقة`;
  }

  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} hr`);
  if (mins > 0) parts.push(`${mins} min`);
  return parts.length > 0 ? parts.join(" ") : "0 min";
}
