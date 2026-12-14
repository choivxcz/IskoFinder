import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored React Bits components (copied verbatim by the ui-motion setup); not our code to restyle.
    "src/components/Counter/**",
    "src/components/CountUp/**",
    "src/components/SplitText/**",
  ]),
]);

export default eslintConfig;
