import type { Locale } from "@softspa/core";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "./locale-switcher";

const navItems = [
  { key: "services", href: "/services" },
  { key: "branches", href: "/branches" },
  { key: "offers", href: "/offers" },
  { key: "gifts", href: "/gifts" },
] as const;

export function SiteHeader({ locale }: { locale: Locale }) {
  const t = useTranslations("nav");
  const brand = useTranslations("brand");

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/85 backdrop-blur-sm">
      <nav
        aria-label={t("menu")}
        className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-4 sm:px-6"
      >
        <Link
          href="/"
          className="flex flex-col leading-tight text-primary transition-opacity hover:opacity-80"
        >
          <span className="text-lg font-semibold">{brand("name")}</span>
          <span className="text-xs text-muted">{brand("tagline")}</span>
        </Link>

        {/*
          `ms-auto` rather than `ml-auto`: the logical property flips with
          direction, so this sits at the end of the bar in both Arabic and
          English without a second rule.
        */}
        <ul className="ms-auto hidden items-center gap-6 md:flex">
          {navItems.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className="text-sm text-ink transition-colors hover:text-primary"
              >
                {t(item.key)}
              </Link>
            </li>
          ))}
        </ul>

        <div className="ms-auto flex items-center gap-3 md:ms-0">
          <LocaleSwitcher locale={locale} />
          <Link
            href="/book"
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
          >
            {t("book")}
          </Link>
        </div>
      </nav>
    </header>
  );
}
