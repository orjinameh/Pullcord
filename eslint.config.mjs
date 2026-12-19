import { defineConfig } from "eslint/config";
import next from "eslint-config-next";

export default defineConfig([
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "packages/**",
      "apps/**",
      "scripts/**",
      "contracts/**",
      "target/**",
    ],
  },
  {
    extends: [...next],
  },
]);
