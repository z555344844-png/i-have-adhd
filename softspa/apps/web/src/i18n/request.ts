import { SPA_TIMEZONE, isLocale } from "@softspa/core";
import { getRequestConfig } from "next-intl/server";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = isLocale(requested) ? requested : routing.defaultLocale;

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
    // Every date on the site renders in branch time, not the visitor's.
    // A customer in Dubai must not see a 09:00 Riyadh appointment as 10:00.
    timeZone: SPA_TIMEZONE,
    now: new Date(),
  };
});
