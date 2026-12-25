import { describe, expect, it } from "@jest/globals";

import { travelRouteMetadata } from "~/app/travel/[[...waypoints]]/metadata";

describe("travelRouteMetadata", () => {
  it("describes the bare planner, canonical at /travel, short of a route", () => {
    for (const names of [[], ["Jita"]]) {
      expect(travelRouteMetadata(names)).toMatchObject({
        title: "Travel Planner",
        path: "/travel",
      });
    }
  });

  it("names a route by its systems and canonicalises to their names", () => {
    const metadata = travelRouteMetadata(["Jita", "Amarr"]);

    expect(metadata.title).toBe("Jita → Amarr Route");
    expect(metadata.path).toBe("/travel/Jita/Amarr");
    expect(metadata.description).toContain("from Jita to Amarr");
  });

  it("lists intermediate waypoints and encodes names that need it", () => {
    const metadata = travelRouteMetadata(["Jita", "New Caldari", "6E-MOW"]);

    expect(metadata.title).toBe("Jita → New Caldari → 6E-MOW Route");
    expect(metadata.description).toContain(
      "from Jita to 6E-MOW, via New Caldari",
    );
    expect(metadata.path).toBe("/travel/Jita/New%20Caldari/6E-MOW");
  });
});
