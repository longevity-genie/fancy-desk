import { defineConfig } from "astro/config";
import solid from "@astrojs/solid-js";

/**
 * A static build: the page holds no desk data. The browser reads the desk through GitHub's API with the
 * person's own token (docs/DECISIONS.md D3). Deploy target from the environment, as in mitoage:
 *   SITE_URL (default http://localhost:4321) and BASE_PATH (default /).
 */
const SITE_URL = process.env["SITE_URL"] || "http://localhost:4321";
const BASE_PATH = process.env["BASE_PATH"] || "/";

export default defineConfig({
  site: SITE_URL,
  base: BASE_PATH,
  output: "static",
  trailingSlash: "always",
  integrations: [solid()],
  build: { inlineStylesheets: "auto" },
});
