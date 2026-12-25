import { defineConfig } from "@kubb/core";
import { pluginClient } from "@kubb/plugin-client";
import { pluginOas } from "@kubb/plugin-oas";
import { pluginTs } from "@kubb/plugin-ts";

export default defineConfig({
  name: "zkillboard-client",
  root: ".",
  input: {
    // Written by hand: zKillboard publishes a catalog of its endpoints
    // (https://zkillboard.com/api/api.json), not an OpenAPI document.
    path: "./swagger.json",
  },
  output: {
    path: "./src/generated",
  },
  plugins: [
    pluginOas({ validate: true }),
    pluginClient({
      importPath: "../../client",
      baseURL: "https://r2z2.zkillboard.com",
      dataReturnType: "full",
    }),
    pluginTs({ enumTypeSuffix: "" }),
  ],
});
