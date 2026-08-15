import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { brand, theme } from "./brand.js";
import { WCAG_AA_LARGE, WCAG_AA_NORMAL, contrastRatio } from "./contrast.js";

const themes = ["light", "dark"] as const;

describe.each(themes)("%s theme accessibility", (name) => {
  const t = theme[name];

  it("body text on the page background meets AA", () => {
    expect(contrastRatio(t.text, t.background)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL);
  });

  it("body text on cards meets AA", () => {
    expect(contrastRatio(t.text, t.surface)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL);
    expect(contrastRatio(t.text, t.surfaceMuted)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL);
  });

  it("muted text still meets AA — it is used for prices and times, not decoration", () => {
    expect(contrastRatio(t.textMuted, t.background)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL);
    expect(contrastRatio(t.textMuted, t.surface)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL);
  });

  it("primary button label is readable on the button", () => {
    expect(contrastRatio(t.primaryContrast, t.primary)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL);
    expect(contrastRatio(t.primaryContrast, t.primaryHover)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL);
  });

  it("accent (tan) is only ever used with its paired contrast colour", () => {
    expect(contrastRatio(t.accentContrast, t.accent)).toBeGreaterThanOrEqual(WCAG_AA_NORMAL);
  });

  it("status colours are legible on the page background", () => {
    for (const status of [t.success, t.warning, t.danger] as const) {
      expect(contrastRatio(status, t.background)).toBeGreaterThanOrEqual(WCAG_AA_LARGE);
    }
  });

  it("the focus ring is visible against every surface it lands on", () => {
    for (const surface of [t.background, t.surface, t.surfaceMuted] as const) {
      expect(contrastRatio(t.focus, surface)).toBeGreaterThanOrEqual(WCAG_AA_LARGE);
    }
  });
});

describe("brand constants", () => {
  it("holds the four canonical brand colours from the guide", () => {
    expect(brand.colors).toEqual({
      primary: "#5F7361",
      sage: "#BCC5BB",
      tan: "#D5BA8D",
      charcoal: "#6A737B",
    });
  });

  it("carries the bilingual tagline exactly", () => {
    expect(brand.taglineLockup).toBe("هدوء حقيقي — Genuine Calm");
  });
});

describe("tokens.css", () => {
  const css = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8");

  /**
   * The CSS file exists for surfaces that can't run our TypeScript (the Odoo
   * invoice template, gift-card renderer, static campaign pages). If it drifts
   * from brand.ts, two surfaces of the same brand start looking different.
   */
  it("agrees with brand.ts on the palette", () => {
    for (const hex of Object.values(brand.colors)) {
      expect(css.toLowerCase()).toContain(hex.toLowerCase());
    }
  });

  it("agrees with brand.ts on every light-theme token", () => {
    for (const [token, hex] of Object.entries(theme.light)) {
      const cssName = `--ss-${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
      expect(css.toLowerCase(), `${cssName} missing or wrong`).toContain(
        `${cssName}: ${hex.toLowerCase()}`,
      );
    }
  });

  it("agrees with brand.ts on every dark-theme token", () => {
    for (const hex of Object.values(theme.dark)) {
      expect(css.toLowerCase()).toContain(hex.toLowerCase());
    }
  });

  it("defines dark for both the system preference and an explicit toggle", () => {
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).toContain(':root:not([data-theme="light"])');
    expect(css).toContain(':root[data-theme="dark"]');
  });

  it("respects reduced motion", () => {
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
