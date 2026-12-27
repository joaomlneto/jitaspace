import { defineConfig } from "@kubb/core";
import { pluginClient } from "@kubb/plugin-client";
import { pluginOas } from "@kubb/plugin-oas";
import { pluginTs } from "@kubb/plugin-ts";
import { pluginZod } from "@kubb/plugin-zod";

export default defineConfig({
  name: "evekill-client",
  root: ".",
  input: {
    // A local copy rather than the live spec, so that installs and builds work
    // while eve-kill.com is down. Refresh it with `pnpm download-schema`.
    path: "./openapi.json",
  },
  output: {
    path: "./src/generated",
  },
  plugins: [
    pluginOas({ validate: true }),
    pluginClient({
      importPath: "../../client",
      baseURL: "https://eve-kill.com/api",
      dataReturnType: "full",
    }),
    // enumTypeSuffix: "" preserves v3 enum type names (`...Enum`); kubb v4
    // defaults this to "Key", which would rename every generated enum type.
    pluginTs({ enumTypeSuffix: "" }),
    pluginZod({ version: "4", importPath: "zod" }),
  ],
});
