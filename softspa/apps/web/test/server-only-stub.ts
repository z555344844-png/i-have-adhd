/**
 * Test stub for the `server-only` package.
 *
 * The real module throws when imported outside a React Server Component,
 * which is exactly what makes it useful — it turns an accidental client
 * import of Odoo credentials into a build failure. Vitest is not an RSC
 * environment, so it needs a no-op here. The guard still applies to
 * `next build`, which is where it matters.
 */
export {};
