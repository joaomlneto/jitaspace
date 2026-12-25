import "@testing-library/jest-dom/jest-globals";

import type { ReactElement, ReactNode } from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";

import type { DungeonDetail } from "~/app/dungeon/[dungeonId]/data";
import DungeonPage from "~/app/dungeon/[dungeonId]/page.client";
import DungeonsPage from "~/app/dungeons/page.client";

// The dungeon page and the /dungeons index name the dungeons the SDE only
// refers to by id from /api/history/dungeon-names, fetched in the browser.

jest.mock("~/app/history/EntityHistory", () => ({
  FetchedEntityHistory: () => null,
}));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href?: string; children?: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const pocket: DungeonDetail = {
  dungeonId: 184,
  described: false,
  name: null,
  description: null,
  gameplayDescription: null,
  archetype: null,
  faction: null,
  restrictions: [],
  missions: [],
  agents: [],
  operations: [],
  related: [],
};

const fetchMock = jest.fn<(url: string) => Promise<unknown>>();
const realFetch = global.fetch;

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ 184: "Seek and Destroy" }),
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});
afterEach(() => {
  global.fetch = realFetch;
});

function renderPage(page: ReactElement) {
  const NuqsWrapper = withNuqsTestingAdapter({ searchParams: "" });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <NuqsWrapper>
        <MantineProvider>{page}</MantineProvider>
      </NuqsWrapper>
    </QueryClientProvider>,
  );
}

describe("DungeonPage", () => {
  it("names a dungeon the SDE leaves unnamed", async () => {
    renderPage(<DungeonPage dungeon={pocket} />);

    expect(
      await screen.findByRole("heading", { name: "Seek and Destroy" }),
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/history/dungeon-names");
    expect(
      screen.getByText(/Its name is read from the game client/),
    ).toBeInTheDocument();
  });

  it("falls back to the id when the names cannot be loaded", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    renderPage(<DungeonPage dungeon={pocket} />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(
      screen.getByRole("heading", { name: "Dungeon 184" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/live only in the game client/),
    ).toBeInTheDocument();
  });

  it("fetches no names for a dungeon the SDE names", () => {
    renderPage(
      <DungeonPage
        dungeon={{
          ...pocket,
          dungeonId: 43,
          described: true,
          name: "Pith Merchant Depot",
        }}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Pith Merchant Depot" }),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("DungeonsPage", () => {
  it("fills in the names the SDE lacks and keeps the ones it has", async () => {
    renderPage(
      <DungeonsPage
        index={{
          dungeons: [
            { dungeonId: 43, described: true, name: "Pith Merchant Depot" },
            { dungeonId: 184, described: false, missionCount: 1 },
          ],
          archetypes: {},
          factions: {},
        }}
      />,
    );

    expect(await screen.findByText("Seek and Destroy")).toBeInTheDocument();
    expect(screen.getByText("Pith Merchant Depot")).toBeInTheDocument();
    expect(screen.queryByText("Dungeon 184")).not.toBeInTheDocument();
  });
});
