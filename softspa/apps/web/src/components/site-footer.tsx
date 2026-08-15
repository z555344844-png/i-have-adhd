import type { Locale } from "@softspa/core";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export function SiteFooter({ locale: _locale }: { locale: Locale }) {
  const t = useTranslations("footer");
  const nav = useTranslations("nav");
  const brand = useTranslations("brand");
  const year = new Date().getFullYear();

  return (
    <footer className="mt-24 border-t border-border bg-surface-muted">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-4">
        <div>
          <p className="text-lg font-semibold text-primary">{brand("name")}</p>
          <p className="mt-2 text-sm text-muted">{t("tagline")}</p>
        </div>

        <FooterColumn
          heading={t("explore")}
          links={[
            { label: nav("services"), href: "/services" },
            { label: nav("branches"), href: "/branches" },
            { label: nav("offers"), href: "/offers" },
            { label: nav("gifts"), href: "/gifts" },
          ]}
        />

        <FooterColumn
          heading={t("company")}
          links={[
            { label: t("about"), href: "/about" },
            { label: t("careers"), href: "/careers" },
            { label: t("contact"), href: "/contact" },
          ]}
        />

        <FooterColumn
          heading={t("legal")}
          links={[
            { label: t("privacy"), href: "/privacy" },
            { label: t("terms"), href: "/terms" },
          ]}
        />
      </div>

      <div className="border-t border-border">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-muted sm:px-6">
          © {year} {t("rights")}
        </p>
      </div>
    </footer>
  );
}

function FooterColumn({
  heading,
  links,
}: {
  heading: string;
  links: { label: string; href: string }[];
}) {
  return (
    <nav aria-label={heading}>
      <h2 className="text-sm font-semibold text-ink">{heading}</h2>
      <ul className="mt-4 space-y-2">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="text-sm text-muted transition-colors hover:text-primary"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
