import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  // Browsers with light-dark(); anything older gets a fallback that ignores the in-app theme choice.
  build: { target: "es2022", cssTarget: ["chrome123", "firefox120", "safari17.5"], modulePreload: { polyfill: false } },
  test: { server: { deps: { inline: [/zmk-studio-ts-client/] } } },
});
