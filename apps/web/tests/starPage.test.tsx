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
    star: { findUnique: (...a: unknown[]) => mockFindUnique(...a) },
  },
}));

// No hook may supply what the page shows: ESI bars search engines.
jest.mock("@jitaspace/hooks", () => ({}));

jest.mock("@jitaspace/ui", () => ({
  StarAvatar: () => null,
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

/** Tanoo's star, as the SDE has it: the age is in seconds. */
const TANOO_STAR = {
  typeId: 45041,
  type: { name: "Sun K5 (Orange Bright)" },
  age: BigInt("450099996956557300"),
  luminosity: 0.01575,
  radius: BigInt(63350000),
  spectralClass: "K2 V",
  temperature: BigInt(4567),
  solarSystem: {
    solarSystemId: 30000001,
    name: "Tanoo",
    securityStatus: 0.8583,
    constellation: {
      constellationId: 20000001,
      name: "San Matar",
      region: { regionId: 10000001, name: "Derelik" },
    },
    Planet: [{ planetId: 40000002, name: "Tanoo I" }],
  },
};

// `params` is awaited in the async child, never in `Page` itself, so the route
// keeps a synchronous shell that Next can prerender.
function resolvePage(starId: string) {
  const Page = require("~/app/star/[starId]/page").default;
  const tree = Page({ params: Promise.resolve({ starId }) });
  expect(tree.type).toBe(Suspense);
  const child = tree.props.children;
  return child.type(child.props) as Promise<ReactElement>;
}

async function renderPage() {
  render(<MantineProvider>{await resolvePage("40000001")}</MantineProvider>);
}

const hrefs = () =>
  screen.getAllByRole("link").map((link) => link.getAttribute("href"));

beforeEach(() => {
  mockFindUnique.mockReset();
  mockFindUnique.mockResolvedValue(TANOO_STAR);
});

describe("star page", () => {
  it("server-renders the star from our database", async () => {
    await renderPage();

    for (const text of [
      "Tanoo - Star",
      "Security 0.8583",
      "Sun K5 (Orange Bright)",
      // ESI reports 14,262,808,228 years for the same star.
      "14.3 billion years",
      "0.01575",
      "63,350 km",
      "K2 V",
      "4,567 K",
      "Tanoo I",
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    for (const text of ["San Matar", "Derelik"]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    // The constellation and region anchors are stubbed without an href.
    expect(hrefs()).toEqual([
      "/system/30000001",
      "/type/45041",
      "/planet/40000002",
    ]);
  });

  it("leaves out the planets of a star without any", async () => {
    mockFindUnique.mockResolvedValue({
      ...TANOO_STAR,
      solarSystem: { ...TANOO_STAR.solarSystem, Planet: [] },
    });
    await renderPage();
    expect(screen.queryByText("Planets")).not.toBeInTheDocument();
  });
});

describe("star page server wrapper", () => {
  it.each(["0", "-1", "040000001", "40000001.0", "bad", ""])(
    "404s %p without a query, rather than serving a second URL",
    async (id) => {
      await expect(resolvePage(id)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(mockFindUnique).not.toHaveBeenCalled();
    },
  );

  it("404s an id with no star", async () => {
    mockFindUnique.mockResolvedValue(null);
    await expect(resolvePage("40000001")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  // The route is cached whole, so a 404 rendered for a failed read would be
  // stored and served after the database recovers. The error must propagate.
  it("lets a failed read throw instead of rendering a 404", async () => {
    mockFindUnique.mockRejectedValue(new Error("db"));
    await expect(resolvePage("40000001")).rejects.toThrow("db");
  });

  it("lists one placeholder param, which 404s without a query", () => {
    const { generateStaticParams } = require("~/app/star/[starId]/page");
    expect(generateStaticParams()).toEqual([{ starId: "0" }]);
  });
});
