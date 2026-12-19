import { defineConfig, mergeConfig } from "vitest/config";
import baseConfig from "../vitest.config.mjs";

export default mergeConfig(baseConfig, defineConfig({
  test: { include: ["scripts/verify-postgrest.check.ts"], disableConsoleIntercept: true },
}));
