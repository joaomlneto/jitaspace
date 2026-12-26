# @jitaspace/cdn-purge

Purges the CDN in front of a self-hosted JitaSpace. The app asks for a purge in
CDN-neutral terms (the whole site, or some path prefixes); this package turns
that into the request its CDN understands.

```ts
import { cdnPurgerFromEnv } from "@jitaspace/cdn-purge";

const purger = cdnPurgerFromEnv(env, "https://www.jita.space");
await purger?.purge({ pathPrefixes: ["/alliance/1354830081"] });
await purger?.purge({ wholeSite: true });
```

`cdnPurgerFromEnv` returns `undefined` when no CDN is configured, which is the
right answer on Vercel (Next purges Vercel's CDN itself) and on a host with no
CDN in front.

| CDN        | Settings                                                                             |
| ---------- | ------------------------------------------------------------------------------------ |
| Cloudflare | `CLOUDFLARE_ZONE_ID`, `CLOUDFLARE_API_TOKEN` (token with the Cache Purge permission) |

Both targets stay on the site's own host, so other hosts in the same zone keep
their cache. A prefix also clears the URL's query-string variants, such as the
`?_rsc=` requests of client-side navigations.

## Adding a CDN

Write a `create<Name>Purger` returning a `CdnPurger`, add its settings to
`CdnPurgeEnv` and a branch to `cdnPurgerFromEnv`. Nothing in the web app changes
beyond passing the new settings through its `env.ts`.
