# @jitaspace/zkillboard-client

TypeScript client for [zKillboard](https://zkillboard.com)'s R2Z2 live killmail feed, generated with [Kubb](https://kubb.dev).

> **Do not edit files in `src/generated/` directly.** Edit `swagger.json` and run `pnpm kubb:generate`.

`swagger.json` is written by hand, because zKillboard publishes [documentation](https://zkillboard.com/api/docs/) and a [catalog of its endpoints](https://zkillboard.com/api/api.json) but no OpenAPI document. It covers the live feed only; add other endpoints from the catalog as they are needed.

## Usage

```ts
import {
  getEphemeralKillmail,
  getEphemeralSequence,
} from "@jitaspace/zkillboard-client";

const { sequence } = (await getEphemeralSequence()).data;
const { esi, zkb } = (await getEphemeralKillmail(sequence)).data;
```

Every request sends the `User-Agent` zKillboard requires. A response outside the 2xx range rejects with an `AxiosError`.

## Feed rules

zKillboard blocks IPs that break these, across all of `r2z2.zkillboard.com`:

- Read `sequence.json` only to find a starting point. Then keep your own position and add one after each killmail.
- At most 15 requests per second per IP.
- A 404 means the next killmail is not there yet. Wait at least 6 seconds and ask for the same sequence again.
- On a 429, stop all requests and back off.

Files stay available for at least 24 hours.
