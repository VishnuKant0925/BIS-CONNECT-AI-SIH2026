import ts from "typescript-eslint";
import next from "eslint-config-next/core-web-vitals";
export default [
  { ignores: ["**/.next/**", "**/dist/**", "**/node_modules/**", "**/.venv/**", "**/.local/**"] },
  ...next.map((rule) => ({ ...rule, files: ["apps/web/**/*.tsx", "apps/web/**/*.ts"] })),
  ...ts.configs.recommended.map((rule) => ({ ...rule, files: ["**/*.ts", "**/*.tsx"] })),
  {
    rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }] },
    settings: { next: { rootDir: "apps/web/" } },
  },
];
