import "@testing-library/jest-dom/jest-globals";

import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react";

import type * as StructurePageModule from "~/app/structure/[structureId]/page";
import type * as TravelPageModule from "~/app/travel/[[...waypoints]]/page";
import type * as ScopeGuardFeatureModule from "~/components/ScopeGuard/scopeGuardFeature";
import type { JitaApp } from "~/config/apps";

// The metadata of the routes made crawlable alongside the logged-in pages:
// /travel, whose routes name and canonicalise their systems, and /structure,
// which has nothing to show a crawler and asks to stay out of the index.

const mockGetTravelPageData = jest.fn<
  (waypoints: string[] | undefined) => Promise<{
    solarSystems: Record<string, { name: string }>;
    initialWaypoints: string[];
  }>
>();

jest.mock("~/app/travel/[[...waypoints]]/data", () => ({
  getTravelPageData: (waypoints: string[] | undefined) =>
    mockGetTravelPageData(waypoints),
}));
jest.mock("~/app/travel/[[...waypoints]]/page.client", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("~/app/structure/[structureId]/page.client", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("~/components/PageSkeleton", () => ({ PageSkeleton: () => null }));

type TravelPage = typeof TravelPageModule;
type StructurePage = typeof StructurePageModule;

// Required lazily: jest.mock is not hoisted above imports in this setup.
const travelPage = () =>
  require("~/app/travel/[[...waypoints]]/page") as TravelPage;
const structurePage = () =>
  require("~/app/structure/[structureId]/page") as StructurePage;

const travelParams = (waypoints?: string[]) => ({
  params: Promise.resolve({ waypoints }),
});

describe("/travel metadata", () => {
  beforeEach(() => {
    mockGetTravelPageData.mockReset();
  });

  it("names a resolved route and declares its systems' names canonical", async () => {
    mockGetTravelPageData.mockResolvedValue({
      solarSystems: {
        "30000142": { name: "Jita" },
        "30002187": { name: "Amarr" },
      },
      initialWaypoints: ["30000142", "30002187"],
    });

    const meta = await travelPage().generateMetadata(
      travelParams(["jita", "amarr"]),
    );

    expect(mockGetTravelPageData).toHaveBeenCalledWith(["jita", "amarr"]);
    expect(meta.title).toBe("Jita → Amarr Route");
    expect(meta.alternates?.canonical).toBe("/travel/Jita/Amarr");
  });

  it("skips a waypoint id with no system rather than naming it", async () => {
    mockGetTravelPageData.mockResolvedValue({
      solarSystems: { "30000142": { name: "Jita" } },
      initialWaypoints: ["30000142", "30009999"],
    });

    const meta = await travelPage().generateMetadata(
      travelParams(["jita", "30009999"]),
    );

    expect(meta.title).toBe("Travel Planner");
    expect(meta.alternates?.canonical).toBe("/travel");
  });

  it("describes the bare planner when the systems cannot be read", async () => {
    mockGetTravelPageData.mockRejectedValue(new Error("database down"));

    const meta = await travelPage().generateMetadata(
      travelParams(["jita", "amarr"]),
    );

    expect(meta.title).toBe("Travel Planner");
    expect(meta.alternates?.canonical).toBe("/travel");
  });
});

describe("/structure metadata", () => {
  const structureParams = (structureId: string) => ({
    params: Promise.resolve({ structureId }),
  });

  it("gives a structure its own title and canonical, but keeps it out of the index", async () => {
    const meta = await structurePage().generateMetadata(
      structureParams("1035466617946"),
    );

    expect(meta.title).toBe("Structure 1035466617946");
    expect(meta.alternates?.canonical).toBe("/structure/1035466617946");
    expect(meta.robots).toEqual({ index: false, follow: true });
  });

  it("keeps a segment that is not a structure id out of the index, uncanonicalised", async () => {
    for (const segment of ["abc", "0", "01035466617946"]) {
      const meta = await structurePage().generateMetadata(
        structureParams(segment),
      );
      expect(meta).toEqual({ robots: { index: false } });
    }
  });
});

describe("scopeGuardFeature", () => {
  it("takes the name and description from the app and renders its icon", () => {
    const { scopeGuardFeature } =
      require("~/components/ScopeGuard/scopeGuardFeature") as typeof ScopeGuardFeatureModule;
    const app: JitaApp = {
      name: "EveMail",
      description: "Access your correspondence whilst out of the game.",
      Icon: ({ width }) => <span data-testid="app-icon">{String(width)}</span>,
      scopes: {},
    };

    const feature = scopeGuardFeature(app);

    expect(feature.name).toBe("EveMail");
    expect(feature.description).toBe(app.description);
    render(feature.icon as ReactElement);
    expect(screen.getByTestId("app-icon")).toHaveTextContent("64");
  });
});
