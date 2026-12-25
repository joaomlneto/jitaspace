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
    bloodline: { findUnique: (...a: unknown[]) => mockFindUnique(...a) },
  },
}));

// No hook may supply what the page shows: ESI bars search engines.
jest.mock("@jitaspace/hooks", () => ({}));

jest.mock("@jitaspace/ui", () => new Proxy({}, { get: () => () => null }));

jest.mock("@jitaspace/tiptap-eve", () => ({
  sanitizeFormattedEveString: (s: string) => s,
}));

jest.mock("~/components/EveMail", () => ({
  MailMessageViewer: ({ content }: { content: string }) => <p>{content}</p>,
}));

jest.mock("~/components/Skills", () => ({
  characterAttributes: [
    "charisma",
    "intelligence",
    "memory",
    "perception",
    "willpower",
  ],
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href?: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const DETEIS = {
  name: "Deteis",
  description: "Regarded as the leaders of Caldari society.",
  corporationId: 1000006,
  corporation: { name: "Deep Core Mining Inc." },
  raceId: 1,
  race: { name: "Caldari", factionId: 500001 },
  shipType: { typeId: 601, name: "Ibis" },
  charisma: 6,
  intelligence: 7,
  memory: 5,
  perception: 4,
  willpower: 8,
};

// `params` is awaited in the async child, never in `Page` itself, so the route
// keeps a synchronous shell that Next can prerender.
function resolvePage(bloodlineId: string) {
  const Page = require("~/app/bloodline/[bloodlineId]/page").default;
  const tree = Page({ params: Promise.resolve({ bloodlineId }) });
  expect(tree.type).toBe(Suspense);
  const child = tree.props.children;
  return child.type(child.props) as Promise<ReactElement>;
}

async function renderPage() {
  render(<MantineProvider>{await resolvePage("1")}</MantineProvider>);
}

const hrefs = () =>
  screen.getAllByRole("link").map((link) => link.getAttribute("href"));

beforeEach(() => {
  mockFindUnique.mockReset();
  mockFindUnique.mockResolvedValue(DETEIS);
});

describe("bloodline page", () => {
  it("server-renders the bloodline from our database", async () => {
    await renderPage();

    for (const text of [
      "Deteis",
      "Regarded as the leaders of Caldari society.",
      "Deep Core Mining Inc.",
      "Caldari",
      "Ibis",
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    for (const [label, value] of [
      ["Charisma", "6"],
      ["Intelligence", "7"],
      ["Memory", "5"],
      ["Perception", "4"],
      ["Willpower", "8"],
    ] as const) {
      expect(screen.getByText(label).parentElement).toHaveTextContent(
        `${label}${value}`,
      );
    }
    expect(hrefs()).toEqual(["/corporation/1000006", "/race/1", "/type/601"]);
  });

  it("leaves out the description and corvette it does not have", async () => {
    mockFindUnique.mockResolvedValue({
      ...DETEIS,
      description: "",
      race: { name: "Caldari", factionId: null },
      shipType: null,
    });
    await renderPage();
    expect(screen.queryByText("Corvette")).not.toBeInTheDocument();
    expect(screen.queryByText(/Regarded/)).not.toBeInTheDocument();
  });
});

describe("bloodline page server wrapper", () => {
  it.each(["0", "-1", "01", "1.0", "bad", ""])(
    "404s %p without a query, rather than serving a second URL",
    async (id) => {
      await expect(resolvePage(id)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(mockFindUnique).not.toHaveBeenCalled();
    },
  );

  it("404s an id with no bloodline", async () => {
    mockFindUnique.mockResolvedValue(null);
    await expect(resolvePage("1")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  // The route is cached whole, so a 404 rendered for a failed read would be
  // stored and served after the database recovers. The error must propagate.
  it("lets a failed read throw instead of rendering a 404", async () => {
    mockFindUnique.mockRejectedValue(new Error("db"));
    await expect(resolvePage("1")).rejects.toThrow("db");
  });

  it("lists one placeholder param, which 404s without a query", () => {
    const {
      generateStaticParams,
    } = require("~/app/bloodline/[bloodlineId]/page");
    expect(generateStaticParams()).toEqual([{ bloodlineId: "0" }]);
  });
});
