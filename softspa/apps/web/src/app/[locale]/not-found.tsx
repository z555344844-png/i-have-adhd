import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function LocaleNotFound() {
  const t = useTranslations("error.notFound");

  return (
    <div className="mx-auto max-w-2xl px-4 py-32 text-center sm:px-6">
      <h1 className="text-3xl font-semibold text-primary">{t("title")}</h1>
      <p className="mt-4 text-muted">{t("body")}</p>
      <Link
        href="/"
        className="mt-10 inline-block rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
      >
        {t("cta")}
      </Link>
    </div>
  );
}
