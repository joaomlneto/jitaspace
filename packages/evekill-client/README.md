# @jitaspace/evekill-client

TypeScript client for the [EVE-KILL](https://eve-kill.com) API, generated with [Kubb](https://kubb.dev) from the OpenAPI spec EVE-KILL publishes.

> **Do not edit `openapi.json` or `src/generated/` by hand.** Regenerate them.

## Usage

```ts
import { killmail } from "@jitaspace/evekill-client";

const { data } = await killmail("134147430");
```

Each operation is a function, with types and a zod schema for its request and response. Operations under `/admin`, `/me` and `/user` need an EVE-KILL browser session, which this client does not provide.

## Scripts

| Command                | Description                                                     |
| ---------------------- | --------------------------------------------------------------- |
| `pnpm download-schema` | Refresh `openapi.json` from <https://eve-kill.com> (needs `jq`) |
| `pnpm kubb:generate`   | Regenerate `src/generated/` from `openapi.json`                 |
| `pnpm test`            | Test the requests the client makes                              |

`openapi.json` is a checked-in copy so that installs and builds do not depend on eve-kill.com being up. The download adds the path parameters the published spec leaves undeclared (`scripts/declare-path-parameters.jq`).
