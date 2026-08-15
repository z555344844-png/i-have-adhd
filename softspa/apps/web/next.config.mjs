import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Workspace packages ship TypeScript source, not build output.
  transpilePackages: ["@softspa/core", "@softspa/ui"],
  poweredByHeader: false,
  // Trailing-slash-free canonical URLs; one URL per page, no duplicates.
  trailingSlash: false,
  images: {
    // Odoo serves service imagery. The host is environment-specific, so it is
    // derived from ODOO_URL rather than hardcoded.
    remotePatterns: process.env.ODOO_URL
      ? [
          {
            protocol: new URL(process.env.ODOO_URL).protocol.replace(":", ""),
            hostname: new URL(process.env.ODOO_URL).hostname,
          },
        ]
      : [],
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    optimizePackageImports: ["@softspa/core", "@softspa/ui"],
  },
};

export default withNextIntl(nextConfig);
