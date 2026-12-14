import { describe, expect, it, jest } from "@jest/globals";

import {
  cdnPurgerFromEnv,
  CLOUDFLARE_MAX_PREFIXES,
  cloudflarePurgeBody,
  createCloudflarePurger,
} from "../src";

const SITE_URL = "https://www.jita.space";

const accepted = () =>
  Response.json({ success: true, errors: [], result: { id: "zone123" } });

describe("cloudflarePurgeBody", () => {
  it("purges paths by prefix on the site's host, without a scheme", () => {
    expect(
      cloudflarePurgeBody(
        { pathPrefixes: ["/alliances", "/alliance/1"] },
        "www.jita.space",
      ),
    ).toEqual({
      prefixes: ["www.jita.space/alliances", "www.jita.space/alliance/1"],
    });
  });

  it("purges the whole site by its host, leaving other hosts alone", () => {
    expect(cloudflarePurgeBody({ wholeSite: true }, "www.jita.space")).toEqual({
      hosts: ["www.jita.space"],
    });
  });

  it("purges the host rather than send more prefixes than one request takes", () => {
    const pathPrefixes = Array.from(
      { length: CLOUDFLARE_MAX_PREFIXES + 1 },
      (_, i) => `/alliance/${i + 1}`,
    );
    expect(cloudflarePurgeBody({ pathPrefixes }, "www.jita.space")).toEqual({
      hosts: ["www.jita.space"],
    });
    expect(
      cloudflarePurgeBody(
        { pathPrefixes: pathPrefixes.slice(0, CLOUDFLARE_MAX_PREFIXES) },
        "www.jita.space",
      ),
    ).toHaveProperty("prefixes");
  });
});

describe("createCloudflarePurger", () => {
  it("posts the purge to the zone with the token", async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(accepted());
    const purger = createCloudflarePurger({
      zoneId: "zone123",
      apiToken: "token456",
      siteUrl: SITE_URL,
      fetch: fetchMock,
    });

    await purger.purge({ pathPrefixes: ["/alliance/7"] });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://api.cloudflare.com/client/v4/zones/zone123/purge_cache",
    );
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer token456" });
    expect(JSON.parse(init?.body as string)).toEqual({
      prefixes: ["www.jita.space/alliance/7"],
    });
  });

  it("throws when Cloudflare refuses the purge", async () => {
    const purger = createCloudflarePurger({
      zoneId: "zone123",
      apiToken: "token456",
      siteUrl: SITE_URL,
      fetch: jest
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json(
            { success: false, errors: [{ code: 1134, message: "rate limit" }] },
            { status: 429 },
          ),
        ),
    });

    await expect(purger.purge({ wholeSite: true })).rejects.toThrow(
      /HTTP 429.*1134/,
    );
  });

  it("throws when a 200 does not say the purge succeeded", async () => {
    const purger = createCloudflarePurger({
      zoneId: "zone123",
      apiToken: "token456",
      siteUrl: SITE_URL,
      fetch: jest
        .fn<typeof fetch>()
        .mockResolvedValue(new Response("not json", { status: 200 })),
    });

    await expect(purger.purge({ wholeSite: true })).rejects.toThrow(/HTTP 200/);
  });
});

describe("cdnPurgerFromEnv", () => {
  it("is Cloudflare when its zone and token are set", () => {
    expect(
      cdnPurgerFromEnv(
        { CLOUDFLARE_ZONE_ID: "zone123", CLOUDFLARE_API_TOKEN: "token456" },
        SITE_URL,
      )?.name,
    ).toBe("Cloudflare");
  });

  it("is nothing when no CDN is fully configured", () => {
    expect(cdnPurgerFromEnv({}, SITE_URL)).toBeUndefined();
    expect(
      cdnPurgerFromEnv({ CLOUDFLARE_ZONE_ID: "zone123" }, SITE_URL),
    ).toBeUndefined();
  });
});
