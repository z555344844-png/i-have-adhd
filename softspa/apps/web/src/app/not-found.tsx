import { DEFAULT_LOCALE, localeDirection, localeTag } from "@softspa/core";

/**
 * A 404 for a URL with no locale prefix at all (`/nonsense`). It cannot use
 * next-intl — there is no locale context outside `[locale]` — so the copy is
 * inline, in Arabic, matching the default locale.
 */
export default function RootNotFound() {
  return (
    <html lang={localeTag[DEFAULT_LOCALE]} dir={localeDirection[DEFAULT_LOCALE]}>
      <body
        style={{
          fontFamily: "'Vazirmatn', system-ui, sans-serif",
          background: "#FBFAF7",
          color: "#3E4750",
          display: "grid",
          placeItems: "center",
          minHeight: "100dvh",
          margin: 0,
        }}
      >
        <main style={{ textAlign: "center", padding: "2rem" }}>
          <h1 style={{ color: "#5F7361", fontSize: "1.75rem", marginBottom: "0.75rem" }}>
            الصفحة غير موجودة
          </h1>
          <p style={{ color: "#6A737B", marginBottom: "2rem" }}>
            ربما تغيّر الرابط أو حُذفت الصفحة.
          </p>
          <a
            href={`/${DEFAULT_LOCALE}`}
            style={{
              background: "#5F7361",
              color: "#FFFFFF",
              padding: "0.75rem 1.5rem",
              borderRadius: "0.75rem",
              textDecoration: "none",
            }}
          >
            العودة للرئيسية
          </a>
        </main>
      </body>
    </html>
  );
}
