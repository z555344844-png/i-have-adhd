import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

/**
 * Locale-aware replacements for next/link and next/navigation. Import these
 * everywhere instead of the Next.js originals — a bare `<Link href="/branches">`
 * drops the locale and bounces the user back to Arabic mid-session.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
