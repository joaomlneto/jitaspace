import "@testing-library/jest-dom/jest-globals";

import type { ReactNode } from "react";
import { Suspense } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import type { SolarSystemSdeInfo } from "~/app/system/[systemId]/types";

const SYSTEM_ID = 30000142;

const mockUseSelectedCharacter = jest.fn();
const mockUseSolarSystemCostIndices = jest.fn();
const mockUseSolarSystemSovereignty = jest.fn();
const mockUseAllSolarSystemJumps = jest.fn();
const mockUseAllSolarSystemKills = jest.fn();
const mockUseGetFwSystems = jest.fn();
const mockUseGetIncursions = jest.fn();
const mockSolarSystemFindUnique =
  jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockFactionFindUnique =
  jest.fn<(...args: unknown[]) => Promise<unknown>>();

// system/[systemId]/page.tsx imports prisma for generateMetadata
jest.mock("~/lib/db", () => ({
  prisma: {
    solarSystem: {
      findUnique: (...args: unknown[]) => mockSolarSystemFindUnique(...args),
    },
    faction: {
      findUnique: (...args: unknown[]) => mockFactionFindUnique(...args),
    },
  },
}));

jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({}),
  usePathname: () => "/",
}));

jest.mock("@jitaspace/hooks", () => ({
  useSelectedCharacter: () => mockUseSelectedCharacter(),
  useSolarSystemCostIndices: () => mockUseSolarSystemCostIndices(),
  useSolarSystemSovereignty: (...args: unknown[]) =>
    mockUseSolarSystemSovereignty(...args),
  useAllSolarSystemJumps: () => mockUseAllSolarSystemJumps(),
  useAllSolarSystemKills: () => mockUseAllSolarSystemKills(),
}));

jest.mock("@jitaspace/esi-client", () => ({
  useGetFwSystems: () => mockUseGetFwSystems(),
  useGetIncursions: () => mockUseGetIncursions(),
}));

// Only the handful of @jitaspace/ui exports the page actually uses. The pure
// helpers return deterministic values so branch behaviour is predictable.
jest.mock("@jitaspace/ui", () => ({
  FactionAvatar: () => null,
  PlanetAvatar: () => null,
  SolarSystemSecurityStatusBadge: () => <span data-testid="sec-badge" />,
  SolarSystemStarAvatar: () => null,
  StarAvatar: () => null,
  StargateAvatar: () => null,
  StationAvatar: () => null,
  Position3DText: () => <span data-testid="position" />,
  formatSecurityStatus: (s: number) => Number(s).toFixed(1),
  isLightSecurityStatus: () => false,
  securityStatusBand: () => "High-Sec",
  securityStatusColor: () => "#4072D9",
}));

jest.mock("~/components/ActionIcon", () => ({
  SetAutopilotDestinationActionIcon: () => <div data-testid="set-autopilot" />,
}));

jest.mock("~/components/Home", () => ({
  SectionHeader: ({ title }: { title: string }) => <h3>{title}</h3>,
}));

jest.mock("~/components/SolarSystem3D", () => ({
  SolarSystem3D: () => <div data-testid="solar-system-3d" />,
}));

// The history chart fetches its own data (React Query); covered by
// systemCostIndices.test.ts.
jest.mock("~/app/system/[systemId]/CostIndexHistory", () => ({
  CostIndexHistory: () => <div data-testid="cost-index-history" />,
  formatCostIndex: (value: number) => `${(value * 100).toFixed(2)}%`,
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({
    href,
    children,
  }: {
    href?: string | object;
    children?: ReactNode;
  }) => <a href={typeof href === "string" ? href : ""}>{children}</a>,
}));

// Everything static about a system is resolved on the server (page.tsx reads
// Prisma) and handed to the client page as a plain prop.
const SDE: SolarSystemSdeInfo = {
  securityStatus: 0.9459,
  securityClass: "B",
  constellation: { id: 20000020, name: "Kimotoro" },
  region: { id: 10000002, name: "The Forge" },
  faction: { id: 500001, name: "Caldari State" },
  star: {
    starId: 40009076,
    name: "Jita star",
    typeId: 3796,
    spectralClass: "K2 V",
    temperature: 3953,
  },
  planets: [
    {
      planetId: 40000010,
      name: "Jita I",
      typeId: 2016,
      moonCount: 2,
      beltCount: 1,
    },
    {
      planetId: 40000020,
      name: "Jita II",
      typeId: 2016,
      moonCount: 0,
      beltCount: 0,
    },
  ],
  stargates: [
    {
      stargateId: 50000001,
      typeId: 16,
      destination: { id: 30000144, name: "Perimeter", securityStatus: 0.95 },
    },
    { stargateId: 50000002, typeId: 16, destination: null },
  ],
  stations: [
    {
      stationId: 60003760,
      name: "Jita IV - Moon 4 - Caldari Navy Assembly Plant",
      typeId: 52678,
    },
  ],
  luminosity: 1.692,
  radius: 1234567,
  wormholeClassId: null,
  position: { x: 1, y: 2, z: 3 },
  isHub: true,
  isBorder: true,
  isFringe: false,
  isCorridor: false,
  isInternational: true,
  isRegional: false,
};

/** A system the SDE lists nothing in. */
const EMPTY_SDE: SolarSystemSdeInfo = {
  ...SDE,
  region: null,
  faction: null,
  star: null,
  planets: [],
  stargates: [],
  stations: [],
};

function renderPage(sde: SolarSystemSdeInfo = SDE) {
  const Page = require("~/app/system/[systemId]/page.client").default;
  return render(
    <MantineProvider>
      <Page systemId={SYSTEM_ID} systemName="Jita" sde={sde} />
    </MantineProvider>,
  );
}

describe("System page", () => {
  beforeEach(() => {
    mockUseSelectedCharacter.mockReset().mockReturnValue(undefined);
    mockUseSolarSystemCostIndices.mockReset().mockReturnValue({ data: {} });
    mockUseSolarSystemSovereignty.mockReset().mockReturnValue(undefined);
    mockUseAllSolarSystemJumps
      .mockReset()
      .mockReturnValue({ data: { data: [] } });
    mockUseAllSolarSystemKills
      .mockReset()
      .mockReturnValue({ data: { data: [] } });
    mockUseGetFwSystems.mockReset().mockReturnValue({ data: { data: [] } });
    mockUseGetIncursions.mockReset().mockReturnValue({ data: { data: [] } });
    mockSolarSystemFindUnique.mockReset().mockResolvedValue({
      name: "Jita",
      securityStatus: 0.9459,
      securityClass: "B",
      star: null,
      Planet: [],
      stargates: [
        {
          stargateId: 50001248,
          typeId: 16,
          DestinationStargate: {
            solarSystem: {
              solarSystemId: 30000144,
              name: "Perimeter",
              securityStatus: 0.9531,
            },
          },
        },
      ],
      stations: [
        { stationId: 60003760, name: "Caldari Navy Assembly Plant", typeId: 1 },
      ],
      luminosity: null,
      radius: null,
      wormholeClassId: null,
      positionX: null,
      positionY: null,
      positionZ: null,
      factionId: null,
      constellation: {
        constellationId: 20000020,
        name: "Kimotoro",
        factionId: null,
        region: { regionId: 10000002, name: "The Forge", factionId: 500001 },
      },
      isHub: false,
      isBorder: false,
      isFringe: false,
      isCorridor: false,
      isInternational: false,
      isRegional: false,
    });
    mockFactionFindUnique
      .mockReset()
      .mockResolvedValue({ name: "Caldari State" });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders every section for a rich system (sovereignty, FW, incursion)", () => {
    mockUseSelectedCharacter.mockReturnValue({ characterId: 123456789 });
    mockUseSolarSystemCostIndices.mockReturnValue({
      data: {
        [SYSTEM_ID]: {
          cost_indices: [
            { activity: "manufacturing", cost_index: 0.0512 },
            { activity: "researching_time_efficiency", cost_index: 0.0123 },
          ],
        },
      },
    });
    mockUseAllSolarSystemJumps.mockReturnValue({
      data: { data: [{ system_id: SYSTEM_ID, ship_jumps: 2105 }] },
    });
    mockUseAllSolarSystemKills.mockReturnValue({
      data: {
        data: [
          {
            system_id: SYSTEM_ID,
            ship_kills: 65,
            pod_kills: 62,
            npc_kills: 43,
          },
        ],
      },
    });
    mockUseSolarSystemSovereignty.mockReturnValue({ faction_id: 500001 });
    mockUseGetFwSystems.mockReturnValue({
      data: {
        data: [
          {
            solar_system_id: SYSTEM_ID,
            contested: "contested",
            owner_faction_id: 500001,
            occupier_faction_id: 500002,
            victory_points: 1000,
            victory_points_threshold: 3000,
          },
        ],
      },
    });
    mockUseGetIncursions.mockReturnValue({
      data: {
        data: [
          {
            constellation_id: 20000020,
            faction_id: 500019,
            has_boss: true,
            infested_solar_systems: [SYSTEM_ID],
            influence: 0.5,
            staging_solar_system_id: SYSTEM_ID,
            state: "established",
            type: "Incursion",
          },
        ],
      },
    });

    renderPage();

    // Header widgets
    expect(screen.getByTestId("set-autopilot")).toBeInTheDocument();
    expect(screen.getByText("The Forge")).toBeInTheDocument();
    expect(screen.getByText("Kimotoro")).toBeInTheDocument();
    expect(screen.getAllByTestId("sec-badge").length).toBeGreaterThan(0);

    // External links
    expect(screen.getByRole("link", { name: /DOTLAN/ })).toHaveAttribute(
      "href",
      `https://evemaps.dotlan.net/system/${SYSTEM_ID}`,
    );
    expect(screen.getByRole("link", { name: /zKillboard/ })).toHaveAttribute(
      "href",
      `https://zkillboard.com/system/${SYSTEM_ID}`,
    );
    expect(screen.getByRole("link", { name: /Eveeye/ })).toHaveAttribute(
      "href",
      `https://eveeye.com/?s=${SYSTEM_ID}`,
    );
    expect(screen.getByRole("link", { name: /Adam4EVE/ })).toHaveAttribute(
      "href",
      `https://www.adam4eve.eu/location.php?id=${SYSTEM_ID}`,
    );

    // Section headers
    expect(screen.getByText("Activity · Last Hour")).toBeInTheDocument();
    expect(screen.getByText("Celestials")).toBeInTheDocument();
    expect(screen.getByText("Stargates")).toBeInTheDocument();
    expect(screen.getByText("Stations")).toBeInTheDocument();
    expect(screen.getByText("Industry Indices")).toBeInTheDocument();
    expect(screen.getByText("System Information")).toBeInTheDocument();

    // Live activity value
    expect(screen.getByText("2,105")).toBeInTheDocument();

    // Control panels
    expect(screen.getByText("Sovereignty")).toBeInTheDocument();
    expect(screen.getByText("Faction Warfare")).toBeInTheDocument();
    expect(screen.getByText("Incursion")).toBeInTheDocument();
    expect(
      screen.getByText(/1,000 \/ 3,000 victory points/),
    ).toBeInTheDocument();
    expect(screen.getByText(/50% influence/)).toBeInTheDocument();

    // Industry indices (cost_index rendered as a percentage, underscores spaced)
    expect(screen.getByText("manufacturing")).toBeInTheDocument();
    expect(screen.getByText("5.12%")).toBeInTheDocument();
    expect(screen.getByText("researching time efficiency")).toBeInTheDocument();
    expect(screen.getByTestId("cost-index-history")).toBeInTheDocument();

    // System information + SDE-derived data
    expect(screen.getByText("Security Status")).toBeInTheDocument();
    expect(screen.getByText("0.95")).toBeInTheDocument();
    expect(screen.getByText("1,234,567 m")).toBeInTheDocument();
    expect(screen.getByText("Trade Hub")).toBeInTheDocument();
    expect(screen.getByText("Border")).toBeInTheDocument();
    expect(screen.getByText("Regional")).toBeInTheDocument();
    expect(screen.getByTestId("position")).toBeInTheDocument();
  });

  it("names the system's planets, gates and stations without fetching them", () => {
    renderPage();

    expect(
      screen.getByText(/2 planets · 2 moons · 1 belts · 1 stations · 2 gates/),
    ).toBeInTheDocument();
    expect(screen.getByText("Jita star")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Jita II/ })).toHaveAttribute(
      "href",
      "/planet/40000020",
    );
    expect(screen.getByRole("link", { name: /Perimeter/ })).toHaveAttribute(
      "href",
      "/system/30000144",
    );
    expect(
      screen.getByText("Jita IV - Moon 4 - Caldari Navy Assembly Plant"),
    ).toBeInTheDocument();
    expect(screen.getByText("Caldari State")).toBeInTheDocument();
    expect(screen.queryByText(/No stargates/)).not.toBeInTheDocument();
  });

  it("handles an empty system while its live data loads", () => {
    // No selected character, no celestials, no live data, no cost indices.
    mockUseAllSolarSystemJumps.mockReturnValue({ data: undefined });
    mockUseAllSolarSystemKills.mockReturnValue({ data: undefined });

    renderPage(EMPTY_SDE);

    // No character -> no autopilot icon
    expect(screen.queryByTestId("set-autopilot")).not.toBeInTheDocument();
    // No sovereignty / FW / incursion -> those panels are hidden
    expect(screen.queryByText("Sovereignty")).not.toBeInTheDocument();
    expect(screen.queryByText("Faction Warfare")).not.toBeInTheDocument();
    expect(screen.queryByText("Incursion")).not.toBeInTheDocument();
    // No cost indices for this system -> section hidden
    expect(screen.queryByText("Industry Indices")).not.toBeInTheDocument();
    expect(screen.queryByTestId("cost-index-history")).not.toBeInTheDocument();
    // Headers and empty-state copy still render
    expect(screen.getByText("Celestials")).toBeInTheDocument();
    expect(screen.getByText("Activity · Last Hour")).toBeInTheDocument();
    expect(
      screen.getByText("No NPC stations in this system."),
    ).toBeInTheDocument();
    // Known space is not "only reachable by wormhole".
    expect(
      screen.getByText("No stargates in this system."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("No star or planets in this system."),
    ).toBeInTheDocument();
  });

  it("labels a wormhole system as W-Space and shows its class", () => {
    renderPage({ ...EMPTY_SDE, securityStatus: -0.99, wormholeClassId: 3 });

    expect(screen.getByText("W-Space")).toBeInTheDocument();
    expect(screen.getByText("Wormhole Class")).toBeInTheDocument();
    expect(screen.getByText(/only reachable by wormhole/)).toBeInTheDocument();
  });

  it("server-renders the system name inside a Suspense boundary", async () => {
    // PageContent validates the id and reads the system identity inside the
    // boundary so a crawler receives entity-specific HTML on the first load.
    const WrapperPage = require("~/app/system/[systemId]/page").default;
    const tree = WrapperPage({
      params: Promise.resolve({ systemId: String(SYSTEM_ID) }),
    });
    expect(tree.type).toBe(Suspense);

    const child = tree.props.children;
    const resolved = await child.type(child.props);
    render(<MantineProvider>{resolved}</MantineProvider>);

    expect(screen.getByRole("heading", { name: "Jita" })).toBeInTheDocument();
    // What only our database can give a crawler: ESI's robots.txt bars it.
    expect(screen.getByText("Perimeter")).toBeInTheDocument();
    expect(screen.getByText("Caldari Navy Assembly Plant")).toBeInTheDocument();
    expect(screen.getByText("Caldari State")).toBeInTheDocument();
  });

  it("titles and describes the system from the same read", async () => {
    const { generateMetadata } = require("~/app/system/[systemId]/page");
    const metadata = await generateMetadata({
      params: Promise.resolve({ systemId: String(SYSTEM_ID) }),
    });
    expect(metadata.title).toBe("Jita");
    expect(metadata.description).toContain(
      "Jita is a 0.9 security solar system in The Forge region",
    );
  });

  it("404s when the system does not exist", async () => {
    mockSolarSystemFindUnique.mockResolvedValue(null);
    const WrapperPage = require("~/app/system/[systemId]/page").default;
    const tree = WrapperPage({
      params: Promise.resolve({ systemId: String(SYSTEM_ID) }),
    });
    const child = tree.props.children;

    await expect(child.type(child.props)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("lets a database failure escape instead of caching it as a 404", async () => {
    mockSolarSystemFindUnique.mockRejectedValue(
      new Error("database unavailable"),
    );
    const WrapperPage = require("~/app/system/[systemId]/page").default;
    const tree = WrapperPage({
      params: Promise.resolve({ systemId: String(SYSTEM_ID) }),
    });
    const child = tree.props.children;

    await expect(child.type(child.props)).rejects.toThrow(
      "database unavailable",
    );
  });

  it("toggles the 3D system map on and off", () => {
    renderPage();

    // Collapsed by default: the section header shows but the map is not mounted.
    expect(screen.getByText("System Map")).toBeInTheDocument();
    expect(screen.queryByTestId("solar-system-3d")).not.toBeInTheDocument();

    // Show -> the map mounts and a "Hide 3D map" control appears.
    fireEvent.click(screen.getByRole("button", { name: /Show 3D map/ }));
    expect(screen.getByTestId("solar-system-3d")).toBeInTheDocument();

    // Hide -> the map unmounts again.
    fireEvent.click(screen.getByRole("button", { name: /Hide 3D map/ }));
    expect(screen.queryByTestId("solar-system-3d")).not.toBeInTheDocument();
  });

  it("404s an id that isn't the canonical spelling", async () => {
    // `/system/030000142` and `/system/30000142.0` used to serve Jita too, one
    // extra indexable URL each. The wrapper rejects the spelling rather than
    // normalising it, so the duplicates retire instead of persisting.
    const WrapperPage = require("~/app/system/[systemId]/page").default;
    const tree = WrapperPage({
      params: Promise.resolve({ systemId: `0${SYSTEM_ID}` }),
    });
    const child = tree.props.children;

    await expect(child.type(child.props)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockSolarSystemFindUnique).not.toHaveBeenCalled();
  });

  // The page is cached whole (ISR), so its title must come from a read that
  // throws on failure: a caught one would store the bare site title.
  it("lets a database failure escape generateMetadata too", async () => {
    mockSolarSystemFindUnique.mockRejectedValue(
      new Error("database unavailable"),
    );
    const { generateMetadata } = require("~/app/system/[systemId]/page");

    await expect(
      generateMetadata({
        params: Promise.resolve({ systemId: String(SYSTEM_ID) }),
      }),
    ).rejects.toThrow("database unavailable");
  });

  it("lists a placeholder id that 404s without a query, for ISR", async () => {
    const {
      default: WrapperPage,
      generateStaticParams,
    } = require("~/app/system/[systemId]/page");
    const params = generateStaticParams();
    expect(params).toEqual([{ systemId: "0" }]);

    const child = WrapperPage({ params: Promise.resolve(params[0]) }).props
      .children;
    await expect(child.type(child.props)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockSolarSystemFindUnique).not.toHaveBeenCalled();
  });
});
