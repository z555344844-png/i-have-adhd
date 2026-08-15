/**
 * URL slugs. Arabic URLs are a deliberate SEO choice — `/ar/الرياض/الخدمات/حمام-مغربي`
 * outranks a transliterated slug for Arabic queries, and it reads as the brand
 * intends. Browsers percent-encode it on the wire; humans and Google both see
 * the Arabic.
 */

/** Arabic diacritics and tatweel, which must not survive into a slug. */
const ARABIC_DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

export function slugify(input: string): string {
  const normalized = input
    .normalize("NFKC")
    .replace(ARABIC_DIACRITICS, "")
    // Unify the alef and yeh variants so "حمّام" and "حمام" don't produce
    // two URLs for one service.
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .trim();

  const slug = normalized
    // Keep Latin letters, digits, and the Arabic block. Everything else
    // becomes a separator.
    .replace(/[^a-z0-9ء-ي]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");

  return slug;
}

/**
 * Odoo record IDs are the real identity; the slug is decoration for humans and
 * search engines. Combining them means a renamed service keeps working and
 * never 404s — we resolve by ID and redirect if the slug drifted.
 */
export function toPathSegment(id: number, name: string): string {
  const slug = slugify(name);
  return slug ? `${slug}-${id}` : String(id);
}

export function parsePathSegment(segment: string): { id: number; slug: string } | null {
  const match = /^(?:(.*)-)?(\d+)$/u.exec(decodeURIComponent(segment));
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return { id, slug: match[1] ?? "" };
}
