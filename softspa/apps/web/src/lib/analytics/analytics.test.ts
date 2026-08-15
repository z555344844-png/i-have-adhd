import { describe, expect, it } from "vitest";
import {
  ATTRIBUTION_STORAGE_KEY,
  type Attribution,
  parseAttribution,
  readAttribution,
  rememberAttribution,
} from "./attribution";
import {
  CONSENT_VERSION,
  essentialOnly,
  grantAll,
  hasDecided,
  parseConsent,
  serializeConsent,
} from "./consent";

describe("consent", () => {
  it("round-trips a decision", () => {
    const granted = grantAll(new Date("2026-08-15T09:00:00.000Z"));
    const parsed = parseConsent(serializeConsent(granted));
    expect(parsed).toEqual(granted);
  });

  it("treats no cookie as no decision, not as consent", () => {
    expect(parseConsent(undefined)).toBeNull();
    expect(parseConsent("")).toBeNull();
    expect(hasDecided(parseConsent(undefined))).toBe(false);
  });

  it("keeps essential-only genuinely essential-only", () => {
    const state = essentialOnly();
    expect(state.analytics).toBe(false);
    expect(state.marketing).toBe(false);
    expect(state.essential).toBe(true);
  });

  it("records when consent was given, as PDPL requires", () => {
    expect(grantAll(new Date("2026-08-15T09:00:00.000Z")).decidedAt).toBe(
      "2026-08-15T09:00:00.000Z",
    );
  });

  it.each([
    ["garbage", "not JSON"],
    ["%7B%22analytics%22%3Atrue%7D", "missing version"],
    [
      encodeURIComponent(
        JSON.stringify({ version: 999, analytics: true, marketing: true, decidedAt: "x" }),
      ),
      "future version",
    ],
    [
      encodeURIComponent(
        JSON.stringify({
          version: CONSENT_VERSION,
          analytics: "yes",
          marketing: true,
          decidedAt: "x",
        }),
      ),
      "wrong type",
    ],
    [
      encodeURIComponent(
        JSON.stringify({
          version: CONSENT_VERSION,
          analytics: true,
          marketing: true,
          decidedAt: "",
        }),
      ),
      "no timestamp",
    ],
  ])("rejects %s (%s) rather than widening permissions", (raw) => {
    // A forged or corrupted cookie must never grant more than the default.
    expect(parseConsent(raw)).toBeNull();
  });
});

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string) {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
}

describe("attribution", () => {
  const now = new Date("2026-08-15T09:00:00.000Z");

  it("captures UTM parameters", () => {
    const url = new URL(
      "https://softspa.sa/ar/offers?utm_source=snapchat&utm_medium=paid&utm_campaign=summer",
    );
    expect(parseAttribution(url, now)).toEqual({
      source: "snapchat",
      medium: "paid",
      campaign: "summer",
      content: null,
      term: null,
      clickId: null,
      landedAt: "2026-08-15T09:00:00.000Z",
      landingPath: "/ar/offers",
    });
  });

  it("captures a click id when there are no UTMs", () => {
    const url = new URL("https://softspa.sa/ar?fbclid=ABC123");
    expect(parseAttribution(url, now)?.clickId).toBe("fbclid:ABC123");
  });

  it("returns null for ordinary organic traffic", () => {
    expect(parseAttribution(new URL("https://softspa.sa/ar/services"), now)).toBeNull();
  });

  it("strips control characters from attacker-supplied values", () => {
    const url = new URL("https://softspa.sa/ar?utm_source=snap%00chat%0Afake");
    expect(parseAttribution(url, now)?.source).toBe("snapchatfake");
  });

  it("caps absurdly long values", () => {
    const url = new URL(`https://softspa.sa/ar?utm_campaign=${"x".repeat(5000)}`);
    expect(parseAttribution(url, now)?.campaign).toHaveLength(200);
  });

  it("keeps first touch when the visitor returns from another source", () => {
    const storage = new MemoryStorage();
    const first = parseAttribution(new URL("https://softspa.sa/ar?utm_source=instagram"), now);
    rememberAttribution(first, storage);

    const second = parseAttribution(new URL("https://softspa.sa/ar?utm_source=google"), now);
    const effective = rememberAttribution(second, storage);

    // Instagram created the demand; Google merely completed the journey.
    expect(effective?.source).toBe("instagram");
    expect(readAttribution(storage)?.source).toBe("instagram");
  });

  it("stores nothing for an organic first visit", () => {
    const storage = new MemoryStorage();
    expect(rememberAttribution(null, storage)).toBeNull();
    expect(storage.getItem(ATTRIBUTION_STORAGE_KEY)).toBeNull();
  });

  it("recovers from a corrupted stored value", () => {
    const storage = new MemoryStorage();
    storage.setItem(ATTRIBUTION_STORAGE_KEY, "{not json");
    const incoming = parseAttribution(new URL("https://softspa.sa/ar?utm_source=tiktok"), now);
    const result: Attribution | null = rememberAttribution(incoming, storage);
    expect(result?.source).toBe("tiktok");
  });
});
