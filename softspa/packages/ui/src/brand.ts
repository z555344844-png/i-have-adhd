/**
 * The Soft Spa brand system, in one place.
 *
 * Every colour, font and spacing decision on any surface — website, gift
 * card, PDF invoice header, WhatsApp media, OG image — reads from here. If a
 * hex code appears anywhere else in this repo, it's a bug.
 *
 * Source: Soft Spa brand guide.
 */

export const brand = {
  name: {
    ar: "سوفت سبا",
    en: "Soft Spa",
  },
  tagline: {
    ar: "هدوء حقيقي",
    en: "Genuine Calm",
  },
  /** The bilingual lockup, used as a closing line. */
  taglineLockup: "هدوء حقيقي — Genuine Calm",

  colors: {
    /** Primary Green — the brand's anchor. Headings, primary actions. */
    primary: "#5F7361",
    /** Sage Green — calm surfaces, cards, dividers. */
    sage: "#BCC5BB",
    /** Tan — the single warm accent. Use sparingly; it is the highlight. */
    tan: "#D5BA8D",
    /** Charcoal — body text. Never pure black; the brand is soft. */
    charcoal: "#6A737B",
  },

  font: {
    /** Vazirmatn covers Arabic and Latin in one family — one font, both scripts. */
    family: "Vazirmatn",
    fallback:
      "'Vazirmatn', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif",
  },
} as const;

/**
 * Semantic tokens, derived from the four brand colours.
 *
 * The brand guide gives a palette, not a UI system, so these fill the gaps
 * (surfaces, borders, states) by tinting the brand colours rather than
 * introducing new hues. Both themes are defined here because the site,
 * the OG images and the gift cards all need the same answers.
 */
export const theme = {
  light: {
    background: "#FBFAF7", // warm off-white, not #fff — softer under Riyadh sun
    surface: "#FFFFFF",
    surfaceMuted: "#F2F4F1",
    border: "#E2E6E0",
    text: "#3E4750", // charcoal, darkened for AA body contrast
    textMuted: "#6A737B",
    primary: "#5F7361",
    primaryHover: "#4E6050",
    primaryContrast: "#FFFFFF",
    accent: "#D5BA8D",
    accentContrast: "#3E4750",
    success: "#4E7A5C",
    warning: "#B8893F",
    danger: "#A4574F",
    focus: "#5F7361",
  },
  dark: {
    background: "#1C201D",
    surface: "#242925",
    surfaceMuted: "#2C322D",
    border: "#3A413B",
    text: "#E8EBE7",
    textMuted: "#AEB6AD",
    primary: "#8FA791",
    primaryHover: "#A3B8A4",
    primaryContrast: "#1C201D",
    accent: "#D5BA8D",
    accentContrast: "#1C201D",
    success: "#7FAE8C",
    warning: "#D8AC6A",
    danger: "#CE8880",
    focus: "#8FA791",
  },
} as const;

export type ThemeName = keyof typeof theme;
export type ThemeTokens = (typeof theme)[ThemeName];

/**
 * A calm brand needs generous space. The scale is deliberately sparse — few
 * choices, applied consistently, is what makes a layout read as unhurried.
 */
export const spacing = {
  xs: "0.25rem",
  sm: "0.5rem",
  md: "1rem",
  lg: "1.5rem",
  xl: "2.5rem",
  "2xl": "4rem",
  "3xl": "6rem",
} as const;

export const radius = {
  sm: "0.375rem",
  md: "0.75rem",
  lg: "1.25rem",
  full: "9999px",
} as const;

/** Soft, low-contrast shadows. Hard drop shadows read as loud. */
export const shadow = {
  sm: "0 1px 2px rgba(62, 71, 80, 0.05)",
  md: "0 4px 16px rgba(62, 71, 80, 0.07)",
  lg: "0 12px 40px rgba(62, 71, 80, 0.10)",
} as const;
