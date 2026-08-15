// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["**/dist/**", "**/.next/**", "**/node_modules/**", "**/coverage/**", "**/.turbo/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],

      // Money and identity rules that a reviewer shouldn't have to catch by eye.
      "no-restricted-syntax": [
        "error",
        {
          // Odoo returns naive UTC datetime strings. `new Date(odooValue)` reads
          // them as local time — a silent three-hour booking error.
          selector:
            "NewExpression[callee.name='Date'][arguments.length=1] > Literal[value=/^\\d{4}-\\d{2}-\\d{2} /]",
          message: "Odoo datetimes are naive UTC. Use odooDatetimeToIso() from @softspa/core.",
        },
        {
          selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
          message:
            "Use crypto.randomUUID() or crypto.randomBytes() — Math.random() is not safe for references, tokens or idempotency keys.",
        },
      ],

      // Prices and phone numbers must never reach a log line.
      "no-console": ["error", { allow: ["warn", "error"] }],

      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-implicit-coercion": "error",
    },
  },
  {
    // Tests may log and may use loose comparisons in assertions.
    files: ["**/*.test.ts", "**/*.spec.ts", "**/tests/**"],
    rules: {
      "no-console": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
);
