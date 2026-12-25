import "@testing-library/jest-dom/jest-globals";

import type { ReactElement, ReactNode } from "react";
import { Suspense } from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";

const mockFindUnique = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  useRouter: () => ({}),
  usePathname: () => "/",
}));

jest.mock("~/lib/db", () => ({
  prisma: {
    planet: { findUnique: (...a: unknown[]) => mockFindUnique(...a) },
  },
}));

// No hook may supply what the page shows: ESI bars search engines.
jest.mock("@jitaspace/hooks", () => ({}));

jest.mock("@jitaspace/ui", () => ({
  Position3DText: ({ position }: { position?: number[] }) => (
    <span>{`Position ${position?.join(" ")}`}</span>
  ),
  SolarSystemSecurityStatusBadge: ({
    securityStatus,
  }: {
    securityStatus?: number;
  }) => <span>{`Security ${securityStatus}`}</span>,
  TypeAvatar: () => null,
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href?: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

/** Tanoo I, as the SDE has it. */
const TANOO_I = {
  name: "Tanoo I",
  typeId: 11,
  type: { name: "Planet (Temperate)" },
  solarSystem: {
    solarSystemId: 30000001,
    name: "Tanoo",
    securityStatus: 0.8583,
    constellation: {
      constellationId: 20000001,
      name: "San Matar",
      region: { regionId: 10000001, name: "Derelik" },
    },
  },
  temperature: 289.362122,
  radius: 5060000,
  surfaceGravity: 8.389388,
  escapeVelocity: 9214.152344,
  orbitRadius: 179077005312,
  orbitPeriod: 348324992,
  positionX: 1,
  positionY: 2,
  positionZ: 3,
  _count: { moons: 1, asteroidBelts: 2 },
};

// `params` is awaited in the async child, never in `Page` itself, so the route
// keeps a synchronous shell that Next can prerender.
function resolvePage(planetId: string) {
  const Page = require("~/app/planet/[planetId]/page").default;
  const tree = Page({ params: Promise.resolve({ planetId }) });
  expect(tree.type).toBe(Suspense);
  const child = tree.props.children;
  return child.type(child.props) as Promise<ReactElement>;
}

async function renderPage() {
  render(<MantineProvider>{await resolvePage("40000002")}</MantineProvider>);
}

const hrefs = () =>
  screen.getAllByRole("link").map((link) => link.getAttribute("href"));

beforeEach(() => {
  mockFindUnique.mockReset();
  mockFindUnique.mockResolvedValue(TANOO_I);
});

describe("planet page", () => {
  it("server-renders the planet from our database", async () => {
    await renderPage();

    for (const text of [
      "Tanoo I",
      "Security 0.8583",
      "Planet (Temperate)",
      "289 K",
      "5,060 km",
      "8.4 m/s²",
      "9.2 km/s",
      "1.20 AU",
      "4,031.5 days",
      "Position 1 2 3",
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    for (const text of ["San Matar", "Derelik"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    // The constellation and region anchors are stubbed without an href.
    expect(hrefs()).toEqual(["/system/30000001", "/type/11"]);
  });

  it("leaves out what the SDE does not know", async () => {
    mockFindUnique.mockResolvedValue({
      ...TANOO_I,
      solarSystem: {
        ...TANOO_I.solarSystem,
        constellation: { ...TANOO_I.solarSystem.constellation, region: null },
      },
      temperature: null,
      positionX: null,
    });
    await renderPage();

    expect(screen.queryByText("Region")).not.toBeInTheDocument();
    expect(screen.queryByText("Temperature")).not.toBeInTheDocument();
    expect(screen.queryByText("Position")).not.toBeInTheDocument();
    expect(screen.getByText("Radius")).toBeInTheDocument();
  });
});

describe("planet page server wrapper", () => {
  it.each(["0", "-1", "040000002", "40000002.0", "bad", ""])(
    "404s %p without a query, rather than serving a second URL",
    async (id) => {
      await expect(resolvePage(id)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(mockFindUnique).not.toHaveBeenCalled();
    },
  );

  it("404s an id with no planet", async () => {
    mockFindUnique.mockResolvedValue(null);
    await expect(resolvePage("40000002")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  // The route is cached whole, so a 404 rendered for a failed read would be
  // stored and served after the database recovers. The error must propagate.
  it("lets a failed read throw instead of rendering a 404", async () => {
    mockFindUnique.mockRejectedValue(new Error("db"));
    await expect(resolvePage("40000002")).rejects.toThrow("db");
  });

  it("lists one placeholder param, which 404s without a query", () => {
    const { generateStaticParams } = require("~/app/planet/[planetId]/page");
    expect(generateStaticParams()).toEqual([{ planetId: "0" }]);
  });
});
