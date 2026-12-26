import { defineConfig } from "@kubb/core";
import { pluginClient } from "@kubb/plugin-client";
import { pluginOas } from "@kubb/plugin-oas";
import { pluginTs } from "@kubb/plugin-ts";
import { pluginZod } from "@kubb/plugin-zod";

export default defineConfig(() => {
  return {
    name: "sde-client",
    root: ".",
    input: {
      // Assembled from the record schemas CCP publishes with each SDE table
      // (the SDE has no OpenAPI document of its own); see
      // scripts/download-schema.ts.
      path: "./swagger.json",
    },
    output: {
      path: "./src/generated",
    },
    plugins: [
      pluginOas({ validate: true }),
      pluginClient({
        importPath: "../../client",
        dataReturnType: "data",
      }),
      pluginTs({ enumTypeSuffix: "" }),
      pluginZod({ version: "4", importPath: "zod" }),
    ],
  };
});
