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
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";

import type { BuildPage, EntityTimeline } from "~/lib/history";
import type { EntityHistoryData } from "~/lib/history-entity-page";

// ── mocks ────────────────────────────────────────────────────────────────────

// Only the fields the tests drive off are named; everything else the component
// passes to `useQuery` is irrelevant here.
interface MockQueryOptions {
  queryKey?: unknown[];
  queryFn?: () => unknown;
  staleTime?: number | ((query: { state: { data: unknown } }) => number);
  retry?: (failureCount: number, error: unknown) => boolean;
}
const mockUseQuery = jest.fn<(opts: MockQueryOptions) => unknown>();
jest.mock("@tanstack/react-query", () => ({
  useQuery: (opts: MockQueryOptions) => mockUseQuery(opts),
  // Read by the app's retry policy (`~/lib/queryRetry`): these run as a browser.
  environmentManager: { isServer: () => false },
}));

// The history index page embeds the recharts-backed activity BarChart; stub it
// so these render tests don't depend on chart layout in jsdom.
jest.mock("@mantine/charts", () => ({
  BarChart: () => <div data-testid="barchart" />,
}));

// Stub the server functions so the Prisma-backed @jitaspace/db-builds module is
// never loaded; they're only passed as queryFn to the (mocked) useQuery anyway.
jest.mock("~/lib/history-actions", () => ({
  getBuildRangeChanges: jest.fn(),
}));

// The index page server-renders the day-cached index from ~/lib/history-cache
// (via _load-index); stub it and next/server's connection() so importing the page
// doesn't pull in @jitaspace/db-builds or need the Next request runtime.
jest.mock("~/lib/history-cache", () => ({
  getCachedHistoryIndex: jest.fn(),
  getCachedEntityTimeline: jest.fn(),
}));
jest.mock("next/server", () => ({ connection: () => Promise.resolve() }));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
  // The compare page reads the selected builds from the URL.
  useSearchParams: () => new URLSearchParams("from=100&to=200"),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

jest.mock("next/link", () => ({
  __esModule: true,
  default: ({
    href,
    children,
  }: {
    href?: string | object;
    children?: React.ReactNode;
  }) => <a href={typeof href === "string" ? href : ""}>{children}</a>,
}));

// ── fixtures ───────────────────────────────────────────────────────────────

const TIMELINE = {
  entityType: "type",
  entityId: 587,
  events: [
    {
      build: 100,
      date: "2025-01-01",
      collection: "typeDogma",
      fromBuild: 99,
      server: "tranquility",
      provenance: "resource-server",
      v: 1,
      kind: "modified",
      fields: {
        dogmaAttributes: {
          from: [{ attributeID: 3, value: 0 }],
          to: [{ attributeID: 3, value: 1 }],
        },
      },
    },
    {
      build: 99,
      date: "2024-06-01",
      collection: "types",
      v: 1,
      kind: "modified",
      fields: {
        designerIDs: { to: [1000049] },
        mass: { from: 1000, to: 1100 },
      },
    },
    {
      build: 98,
      date: "2024-01-01",
      collection: "types",
      fromBuild: 97,
      server: "tranquility",
      provenance: "sde",
      v: 1,
      kind: "added",
      values: { typeName: "Rifter", mass: 1067000 },
    },
    {
      build: 101,
      date: "2025-02-01",
      collection: "types",
      v: 1,
      kind: "modified",
      fields: {
        groupID: { from: 25, to: 26 },
        raceID: { from: 1, to: 2 },
        factionID: { from: 500001, to: 500002 },
        marketGroupID: { from: 10, to: 11 },
        wreckTypeID: { from: 1, to: 2 },
        basePrice: { from: 100, to: 200 },
        types: { from: [587], to: [587, 588] },
      },
    },
    {
      build: 97,
      date: "2023-12-01",
      collection: "typeDogma",
      v: 1,
      kind: "added",
      values: {
        dogmaAttributes: [
          { attributeID: 9, value: 350 },
          { attributeID: 11, value: 40 },
        ],
      },
    },
  ],
};

/**
 * What the server reads with a timeline (`getCachedEntityHistory`): the
 * timeline plus a label for every id in it, so the page renders named without
 * a single lookup.
 */
const ENTITY_HISTORY: EntityHistoryData = {
  entityType: "type",
  entityId: 587,
  name: "Rifter",
  timeline: TIMELINE as EntityTimeline,
  labels: {
    names: {
      type: {
        1: "Rifter Wreck",
        2: "Frigate Wreck",
        587: "Rifter",
        588: "Slasher",
      },
      group: { 25: "Frigate", 26: "Assault Frigate" },
      category: { 6: "Ship" },
      marketGroup: {
        4: "Ships",
        10: "Standard Frigates",
        11: "Faction Frigates",
      },
      race: { 1: "Caldari", 2: "Minmatar" },
      faction: { 500001: "Caldari State", 500002: "Minmatar Republic" },
      dogmaAttribute: {
        3: "Damage",
        9: "Structure Hitpoints",
        11: "Powergrid Output",
      },
      npcCorporation: { 1000049: "Thukker Mix" },
      dogmaUnit: { 1: "Length" },
    },
    parents: {
      type: { 587: 25, 588: 25 },
      group: { 25: 6, 26: 6 },
      marketGroup: { 10: 4, 11: 4 },
    },
    attributes: {
      9: { unitId: 1, highIsGood: true },
      11: { unitId: 2, highIsGood: true },
    },
    unitSymbols: { 1: "HP", 2: "MW" },
    messages: {},
  },
};

const BUILD_PAGE: BuildPage = {
  build: 3383521,
  date: "2026-06-08",
  changes: [
    { entityId: 91920, entityType: "type", collection: "types", kind: "added" },
    {
      entityId: 587,
      entityType: "type",
      collection: "typeDogma",
      kind: "modified",
    },
    { entityId: 999, entityType: "type", collection: "types", kind: "removed" },
    { entityId: 1, entityType: "skin", collection: "skins", kind: "added" },
  ],
  // 999 is left unnamed: a lookup that found nothing.
  names: {
    type: { 91920: "Pochven Spawner", 587: "Rifter" },
    skin: { 1: "Rifter Tash-Murkon" },
  },
  files: { added: ["res:/a.png"], changed: ["res:/b.png"], removed: [] },
  strings: {
    "en-us": [
      { id: 1, kind: "added", to: "Hello" },
      { id: 2, kind: "changed", from: "Old name", to: "New name" },
      { id: 3, kind: "removed", from: "Gone" },
    ],
    de: [{ id: 1, kind: "added", to: "Hallo" }],
  },
};

const EMPTY_BUILD_PAGE: BuildPage = {
  build: 3383522,
  date: null,
  changes: [],
  names: {},
  files: { added: [], changed: [], removed: [] },
  strings: {},
};

const HISTORY_INDEX = {
  generatedAt: "x",
  collections: ["types", "typeDogma"],
  entityTypes: ["type", "skin"],
  entityCountsByType: { type: 1, skin: 1 },
  builds: [
    {
      build: 100,
      date: "2025-01-01",
      changeCount: 5,
      byCollection: { types: 3, typeDogma: 2 },
    },
    { build: 99, date: "2024-06-01", changeCount: 0 },
  ],
};

const RANGE_CHANGES = {
  from: 100,
  to: 200,
  fromDate: "2025-01-01",
  toDate: "2025-02-01",
  // 588 has no entry: a type our SDE tables cannot name.
  names: { type: { 587: "Vexor" } },
  changes: [
    {
      entityId: 587,
      entityType: "type",
      collection: "types",
      v: 1,
      kind: "modified",
      fields: {},
    },
    {
      entityId: 588,
      entityType: "type",
      collection: "types",
      v: 1,
      kind: "added",
    },
  ],
};

/**
 * The per-type name lookups (`<TypeName>`'s `resolveTypeLabel` query) issued
 * while rendering. The change lists must issue none: names arrive with the
 * changes, and a lookup per row queues one server action per changed type.
 */
const typeNameLookups = () =>
  mockUseQuery.mock.calls.filter(
    ([o]) => o.queryKey?.[1] === "sde" && o.queryKey[2] === "type",
  );

function dataFor(opts: { queryKey?: unknown[] }) {
  const k = opts.queryKey?.[0];
  const ready = { isLoading: false, isPending: false, isFetching: false };
  if (k === "history-index") return { data: HISTORY_INDEX, ...ready };
  if (k === "history-entity") return { data: TIMELINE, ...ready };
  if (k === "history-compare") return { data: RANGE_CHANGES, ...ready };
  // SDE name lookups (getTypeByIdQueryOptions etc.)
  return { data: { data: { name: "Rifter" } }, ...ready };
}

// The collection filter chips (index, per-build and EntityHistory) are
// nuqs-backed; hasMemory lets chip clicks round-trip through the URL.
const wrap = (ui: React.ReactNode, searchParams = "") =>
  render(<MantineProvider>{ui}</MantineProvider>, {
    wrapper: withNuqsTestingAdapter({ hasMemory: true, searchParams }),
  });

beforeEach(() => {
  mockUseQuery.mockReset();
  mockUseQuery.mockImplementation((opts: { queryKey?: unknown[] }) =>
    dataFor(opts),
  );
});
afterEach(cleanup);

// ── tests ────────────────────────────────────────────────────────────────────

describe("HistoryIndexClient", () => {
  it("renders the build timeline + tracking chips from the index prop", async () => {
    const { default: HistoryIndexClient } =
      await import("~/app/history/page.client");
    wrap(<HistoryIndexClient initialIndex={HISTORY_INDEX} />);
    expect(screen.getByText("Type Change History")).toBeTruthy();
    expect(screen.getByText("Build 100")).toBeTruthy();
  });

  // The chips filter is a tri-state: absent param ⇒ null ⇒ "all selected".
  // Restoring from the URL must therefore narrow, not reset to everything.
  it("restores the collection filter from the URL", async () => {
    const { default: HistoryIndexClient } =
      await import("~/app/history/page.client");
    wrap(
      <HistoryIndexClient initialIndex={HISTORY_INDEX} />,
      "?collections=types",
    );

    // Mantine Chip renders input[type=checkbox] + a sibling label[for]; only
    // the chip named in the URL should be checked.
    const checked = screen
      .getAllByRole("checkbox")
      .filter((c) => (c as HTMLInputElement).checked)
      .map((c) => document.querySelector(`label[for="${c.id}"]`)?.textContent);
    // `types` renders with its display label from COLLECTION_META.
    expect(checked).toEqual(["Type"]);
  });

  it("restores the show-unchanged toggle from the URL", async () => {
    const { default: HistoryIndexClient } =
      await import("~/app/history/page.client");
    wrap(
      <HistoryIndexClient initialIndex={HISTORY_INDEX} />,
      "?unchanged=true",
    );

    // Build 99 has changeCount 0, so it is only listed when unchanged is on.
    expect(screen.getByText("Build 99")).toBeTruthy();
  });

  it("hides unchanged builds by default", async () => {
    const { default: HistoryIndexClient } =
      await import("~/app/history/page.client");
    wrap(<HistoryIndexClient initialIndex={HISTORY_INDEX} />);

    expect(screen.queryByText("Build 99")).toBeNull();
  });

  it("renders an empty state when the index prop is null", async () => {
    const { default: HistoryIndexClient } =
      await import("~/app/history/page.client");
    wrap(<HistoryIndexClient initialIndex={null} />);
    expect(screen.getByText(/No history has been generated/)).toBeTruthy();
  });

  it("virtualizes the build list — renders only a window, not every build", async () => {
    const { default: HistoryIndexClient } =
      await import("~/app/history/page.client");
    // 80 changed builds; the windowed list should mount only ~one viewport.
    const builds = Array.from({ length: 80 }, (_, i) => ({
      build: 1000 + i,
      date: "2024-01-01",
      changeCount: 3,
      byCollection: { types: 3 },
    }));
    wrap(
      <HistoryIndexClient
        initialIndex={{
          generatedAt: "x",
          collections: ["types"],
          entityTypes: ["type"],
          entityCountsByType: { type: 1 },
          builds,
        }}
      />,
    );
    const rows = screen.getAllByText(/^Build \d+$/);
    expect(rows.length).toBeGreaterThan(5); // a window did render
    expect(rows.length).toBeLessThan(40); // but nowhere near all 80
  });
});

describe("EntityHistory", () => {
  it("renders a per-build timeline of changes", async () => {
    const { EntityHistory } = await import("~/app/history/EntityHistory");
    wrap(
      <EntityHistory
        history={ENTITY_HISTORY}
        renderHeader={() => <div>Rifter header</div>}
      />,
    );
    expect(screen.getByText("Rifter header")).toBeTruthy();
    expect(screen.getByText("2025-01-01")).toBeTruthy();
    // per-entry provenance / server / from-build metadata
    expect(screen.getAllByText("Tranquility").length).toBeGreaterThan(0);
    expect(screen.getByText("Resource Server")).toBeTruthy();
    expect(screen.getByText("SDE")).toBeTruthy();
    expect(screen.getByText(/from build 99/)).toBeTruthy();
    expect(screen.getByText(/from build 97/)).toBeTruthy();
  });

  it("labels every id from the server's labels, fetching nothing", async () => {
    const { EntityHistory } = await import("~/app/history/EntityHistory");
    wrap(<EntityHistory history={ENTITY_HISTORY} />);

    const href = (path: string) =>
      document.querySelector(`a[href="${path}"]`)?.textContent;
    // A group with its category crumb; a race, a faction, a type.
    expect(href("/group/26")).toBe("Assault Frigate");
    expect(href("/category/6")).toBe("Ship");
    expect(href("/race/2")).toBe("Minmatar");
    expect(href("/faction/500002")).toBe("Minmatar Republic");
    expect(href("/type/2")).toBe("Frigate Wreck");
    // A market group with its parent chain.
    expect(screen.getAllByText("Ships").length).toBeGreaterThan(0);
    expect(screen.getByText("Faction Frigates")).toBeTruthy();
    // The designer corporation, named and linked.
    expect(href("/corporation/1000049")).toBe("Thukker Mix");
    // Dogma attributes by name, values suffixed with their unit.
    expect(href("/dogma/attribute/9")).toBe("Structure Hitpoints");
    expect(screen.getByText("350 HP")).toBeTruthy();
    expect(screen.getByText("40 MW")).toBeTruthy();
    expect(mockUseQuery).not.toHaveBeenCalled();
  });

  it("shows messages as their text, links places, and leaves the entity's own id plain", async () => {
    const { EntityHistory } = await import("~/app/history/EntityHistory");
    const station: EntityHistoryData = {
      entityType: "npcStation",
      entityId: 60_003_760,
      name: "Jita IV - Moon 4 - Caldari Navy Assembly Plant",
      timeline: {
        entityType: "npcStation",
        entityId: 60_003_760,
        events: [
          {
            build: 100,
            date: "2025-01-01",
            collection: "npcStations",
            v: 1,
            kind: "added",
            values: {
              stationID: 60_003_760,
              solarSystemID: 30_000_142,
              ownerID: 1_000_035,
              descriptionID: 7,
              nameID: 8,
              quoteID: 9,
            },
          },
          {
            build: 101,
            date: "2025-02-01",
            collection: "dogmaAttributes",
            v: 1,
            kind: "modified",
            fields: { categoryID: { from: 1, to: 2 } },
          },
        ],
      },
      labels: {
        ...ENTITY_HISTORY.labels,
        names: {
          solarSystem: { 30_000_142: "Jita" },
          npcCorporation: { 1_000_035: "Caldari Navy" },
          dogmaAttributeCategory: { 1: "Fitting", 2: "Shield" },
          // The inventory category of the same id must not be used.
          category: { 2: "Charge" },
        },
        messages: {
          7: "A <b>busy</b><br>station <scr<i>ipt>.",
          9: "Range < 50 km",
        },
      },
    };
    wrap(<EntityHistory history={station} />);

    const href = (path: string) =>
      document.querySelector(`a[href="${path}"]`)?.textContent;
    expect(href("/system/30000142")).toBe("Jita");
    expect(href("/corporation/1000035")).toBe("Caldari Navy");
    // A message reads as its text (markup stripped, without re-joining a
    // tag split around another), linked to its history.
    expect(href("/string/7")).toBe("A busy station ipt>.");
    // An unclosed "<" is text, not the start of a tag.
    expect(href("/string/9")).toBe("Range < 50 km");
    // One the strings history never recorded stays an id, unlinked.
    expect(screen.getByText("#8").closest("a")).toBeNull();
    // The station's own id links nowhere.
    expect(document.querySelector('a[href="/station/60003760"]')).toBeNull();
    // A dogma attribute's categoryID is its attribute category.
    expect(screen.getByText("Shield")).toBeTruthy();
    expect(screen.queryByText("Charge")).toBeNull();
  });

  it("shows an id the labels do not name as #id", async () => {
    const { EntityHistory } = await import("~/app/history/EntityHistory");
    wrap(
      <EntityHistory
        history={{
          ...ENTITY_HISTORY,
          labels: { ...ENTITY_HISTORY.labels, names: {} },
        }}
      />,
    );
    expect(document.querySelector(`a[href="/group/26"]`)?.textContent).toBe(
      "#26",
    );
  });

  // The item page is cached whole, so its History tab fetches the history
  // from a CDN-cached route rather than reading it during the page's render.
  it("fetches a history from the host page's route, with a loader until then", async () => {
    const { FetchedEntityHistory } =
      await import("~/app/history/EntityHistory");
    mockUseQuery.mockReturnValue({ data: undefined, isError: false });
    wrap(<FetchedEntityHistory entityType="type" entityId={587} />);
    expect(screen.queryByText("2025-01-01")).toBeNull();
    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ["entity-history", "/api/history/entity/type/587"],
      }),
    );

    cleanup();
    mockUseQuery.mockReturnValue({ data: ENTITY_HISTORY, isError: false });
    wrap(<FetchedEntityHistory entityType="type" entityId={587} />);
    expect(screen.getByText("2025-01-01")).toBeTruthy();

    cleanup();
    mockUseQuery.mockReturnValue({ data: undefined, isError: true });
    wrap(<FetchedEntityHistory entityType="type" entityId={587} />);
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();
  });

  // A history database that accepts connections and never answers makes each
  // attempt wait out the route's 20 s timeout, so the default three retries
  // held the loader for over a minute.
  it("retries a failed history load once at most, and never a 404", async () => {
    const { FetchedEntityHistory } =
      await import("~/app/history/EntityHistory");
    mockUseQuery.mockReturnValue({ data: undefined, isError: false });
    wrap(<FetchedEntityHistory entityType="type" entityId={587} />);
    const opts = mockUseQuery.mock.calls.at(-1)?.[0];
    const retry = opts?.retry;
    if (!retry) throw new Error("FetchedEntityHistory sets no retry policy");

    globalThis.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 500 }),
    ) as unknown as typeof fetch;
    const serverError = await Promise.resolve(opts.queryFn?.()).catch(
      (e: unknown) => e,
    );
    expect(retry(0, serverError)).toBe(true);
    expect(retry(1, serverError)).toBe(false);

    globalThis.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 404 }),
    ) as unknown as typeof fetch;
    const notFound = await Promise.resolve(opts.queryFn?.()).catch(
      (e: unknown) => e,
    );
    expect(retry(0, notFound)).toBe(false);
  });

  it("reads the history from the route, and fails the query on an error answer", async () => {
    const { FetchedEntityHistory } =
      await import("~/app/history/EntityHistory");
    mockUseQuery.mockReturnValue({ data: undefined, isError: false });
    wrap(<FetchedEntityHistory entityType="type" entityId={587} />);
    const queryFn = mockUseQuery.mock.calls.at(-1)?.[0].queryFn;

    const fetchMock = jest.fn((_url: string) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(ENTITY_HISTORY),
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(Promise.resolve(queryFn?.())).resolves.toEqual(ENTITY_HISTORY);
    expect(fetchMock).toHaveBeenCalledWith("/api/history/entity/type/587");

    fetchMock.mockImplementationOnce(() =>
      Promise.resolve({ ok: false, status: 500 } as never),
    );
    await expect(Promise.resolve(queryFn?.())).rejects.toThrow("HTTP 500");
  });

  it("says when a host page could not load the history", async () => {
    const { EmbeddedEntityHistory } =
      await import("~/app/history/EntityHistory");
    wrap(<EmbeddedEntityHistory history={null} />);
    expect(screen.getByText(/could not be loaded/)).toBeTruthy();

    cleanup();
    wrap(<EmbeddedEntityHistory history={ENTITY_HISTORY} />);
    expect(screen.getByText("2025-01-01")).toBeTruthy();
  });

  // The histCollections param is shared across entities, so it can name a
  // collection this one doesn't have. Without a guard that filters everything
  // out AND renders no chip to untick, stranding the view.
  it("ignores a collection the entity does not have rather than stranding", async () => {
    const { EntityHistory } = await import("~/app/history/EntityHistory");
    wrap(
      <EntityHistory
        history={ENTITY_HISTORY}
        renderHeader={() => <div>Rifter header</div>}
      />,
      "?histCollections=blueprints",
    );

    // The timeline still renders instead of "No changes match…".
    expect(screen.getByText("2025-01-01")).toBeTruthy();
    expect(
      screen.queryByText(/No changes match the selected collections/),
    ).toBeNull();
  });

  // …but a deliberate "untick everything" must still mean empty, not all.
  it("keeps an empty selection empty", async () => {
    const { EntityHistory } = await import("~/app/history/EntityHistory");
    wrap(
      <EntityHistory
        history={ENTITY_HISTORY}
        renderHeader={() => <div>Rifter header</div>}
      />,
      "?histCollections=",
    );

    expect(
      screen.getByText(/No changes match the selected collections/),
    ).toBeTruthy();
  });

  it("renders an empty state when there are no events", async () => {
    const { EntityHistory } = await import("~/app/history/EntityHistory");
    wrap(
      <EntityHistory
        history={{ ...ENTITY_HISTORY, timeline: null }}
        renderHeader={() => <div>empty header</div>}
      />,
    );
    expect(screen.getByText(/No recorded changes/)).toBeTruthy();
  });
});

describe("BuildHistoryClient", () => {
  it("renders the server-read build without fetching anything", async () => {
    const { default: BuildHistoryClient } =
      await import("~/app/history/build/[build]/page.client");
    wrap(<BuildHistoryClient data={BUILD_PAGE} summary={null} />);
    expect(screen.getByText("Build 3383521")).toBeTruthy();
    expect(screen.getByText(/2026-06-08 · 4 changes/)).toBeTruthy();
    expect(screen.getByText("New types")).toBeTruthy();
    expect(screen.getByText("Removed types")).toBeTruthy();
    expect(screen.getByText("Changed types")).toBeTruthy();
    expect(screen.getByText("New skins")).toBeTruthy();

    // Names come from the page data, not from a lookup per row.
    expect(screen.getByText("Pochven Spawner")).toBeTruthy();
    expect(screen.getByText("Rifter")).toBeTruthy();
    // An unnamed type falls back to its kind; the row still carries its id.
    const row = (id: number) =>
      // An item's history is its item page's History tab.
      document.querySelector(`a[href="/type/${id}/history"]`)?.textContent;
    expect(row(999)).toBe("Type #999");
    expect(row(587)).toBe("Rifter #587");
    // Every kind is named, not only types.
    expect(
      document.querySelector(`a[href="/history/skin/1"]`)?.textContent,
    ).toBe("Rifter Tash-Murkon #1");
    expect(mockUseQuery).not.toHaveBeenCalled();
  });

  it("opens with the build's summary, linked and labelled, when it has one", async () => {
    const { default: BuildHistoryClient } =
      await import("~/app/history/build/[build]/page.client");
    wrap(
      <BuildHistoryClient
        data={BUILD_PAGE}
        summary={'<a href="showinfo:32880">Venture</a> gets a bigger hold.'}
      />,
    );
    const link = await screen.findByRole("link", { name: "Venture" });
    expect(link.getAttribute("href")).toBe("/type/32880");
    expect(screen.getByText("AI-generated")).toBeTruthy();

    cleanup();
    wrap(<BuildHistoryClient data={BUILD_PAGE} summary={null} />);
    expect(screen.queryByText("AI-generated")).toBeNull();
  });

  it("expands the file and localization lists from the page data", async () => {
    const { default: BuildHistoryClient } =
      await import("~/app/history/build/[build]/page.client");
    wrap(<BuildHistoryClient data={BUILD_PAGE} summary={null} />);
    expect(screen.getByText("Resources")).toBeTruthy();
    // Counts are derived from the lists themselves.
    expect(screen.getByText(/\+1 · 1 changed · −1/)).toBeTruthy();
    expect(screen.queryByText("res:/a.png")).toBeNull();

    fireEvent.click(screen.getByText(/Files/));
    expect(screen.getByText("res:/a.png")).toBeTruthy();
    expect(screen.getByText("res:/b.png")).toBeTruthy();

    // en-us sorts ahead of the other languages.
    const langs = screen.getAllByText(/English|German/);
    expect(langs.map((el) => el.textContent)).toEqual([
      "▸ English",
      "▸ German",
    ]);
    fireEvent.click(screen.getByText(/English/));
    expect(screen.getByText("Hello")).toBeTruthy();
    // A changed string is one word-level diff: only the changed word is
    // struck and inserted; the shared " name" appears once.
    expect(screen.getByText("Old", { selector: "del" })).toBeTruthy();
    expect(screen.getByText("New", { selector: "ins" })).toBeTruthy();
    expect(screen.getByText("#2").closest("a")?.getAttribute("href")).toBe(
      "/string/2",
    );
    expect(screen.getByText("Gone")).toBeTruthy();
    expect(mockUseQuery).not.toHaveBeenCalled();
  });

  it("narrows the change lists to the collections in the URL", async () => {
    const { default: BuildHistoryClient } =
      await import("~/app/history/build/[build]/page.client");
    wrap(
      <BuildHistoryClient data={BUILD_PAGE} summary={null} />,
      "?collections=skins",
    );
    expect(screen.getByText(/1 changes/)).toBeTruthy();
    expect(screen.getByText("New skins")).toBeTruthy();
    expect(screen.queryByText("New types")).toBeNull();

    cleanup();
    wrap(
      <BuildHistoryClient data={BUILD_PAGE} summary={null} />,
      "?collections=",
    );
    expect(
      screen.getByText(/No changes match the selected collections/),
    ).toBeTruthy();
  });

  it("mounts only the first rows of a long list until it is expanded", async () => {
    const { RowSpoiler } =
      await import("~/app/history/build/[build]/_row-spoiler");
    // jsdom has no layout, so the Spoiler would measure the list as 0px tall and
    // hide its control; report a list taller than the clip instead.
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe = () =>
        this.callback(
          [{ contentRect: { height: 1000 } } as ResizeObserverEntry],
          this,
        );
      unobserve = () => undefined;
      disconnect = () => undefined;
    };
    try {
      const items = Array.from({ length: 100 }, (_, i) => i);
      wrap(
        <RowSpoiler items={items} fz="sm">
          {(visible) => visible.map((i) => <div key={i}>row {i}</div>)}
        </RowSpoiler>,
      );
      const rows = () => screen.getAllByText(/^row \d+$/).length;
      expect(rows()).toBe(40);

      fireEvent.click(await screen.findByText("Show all 100"));
      expect(rows()).toBe(100);

      fireEvent.click(screen.getByText("Show less"));
      expect(rows()).toBe(40);
    } finally {
      globalThis.ResizeObserver = original;
    }
  });

  it("renders the empty state for a build with nothing recorded", async () => {
    const { default: BuildHistoryClient } =
      await import("~/app/history/build/[build]/page.client");
    wrap(<BuildHistoryClient data={EMPTY_BUILD_PAGE} summary={null} />);
    expect(screen.getByText(/No recorded changes for this build/)).toBeTruthy();
    expect(screen.getByText(/Back to history/)).toBeTruthy();
  });

  it("shows only the resources of a build with no decoded-SDE changes", async () => {
    const { default: BuildHistoryClient } =
      await import("~/app/history/build/[build]/page.client");
    wrap(
      <BuildHistoryClient
        data={{ ...EMPTY_BUILD_PAGE, files: BUILD_PAGE.files }}
        summary={null}
      />,
    );
    expect(screen.getByText("Resources")).toBeTruthy();
    expect(screen.getByText("date unknown")).toBeTruthy();
    expect(screen.queryByText(/changes ·/)).toBeNull();
    expect(screen.queryByText(/No changes match/)).toBeNull();
    expect(screen.queryByText(/Localization strings/)).toBeNull();
  });
});

describe("detail page clients + index page", () => {
  it("renders the skin / skinMaterial / entity history clients", async () => {
    const { default: SkinHistoryClient } =
      await import("~/app/history/skin/[skinId]/page.client");
    const { default: SkinMaterialHistoryClient } =
      await import("~/app/history/skinMaterial/[skinMaterialId]/page.client");
    const { default: EntityHistoryClient } =
      await import("~/app/history/[entityType]/[id]/page.client");
    const of = (entityType: string, entityId: number, name: string | null) => ({
      ...ENTITY_HISTORY,
      entityType,
      entityId,
      name,
    });
    wrap(<SkinHistoryClient history={of("skin", 1, "Rifter Tash")} />);
    expect(screen.getByText("Rifter Tash")).toBeTruthy();
    cleanup();
    wrap(<SkinMaterialHistoryClient history={of("skinMaterial", 2, "Tash")} />);
    expect(screen.getByText("Tash")).toBeTruthy();
    cleanup();
    wrap(<EntityHistoryClient history={of("group", 25, "Frigate")} />);
    expect(screen.getByRole("heading", { name: /Frigate/ })).toBeTruthy();
    cleanup();
    // Nothing names it: the kind's label heads the page instead.
    wrap(<EntityHistoryClient history={of("group", 25, null)} />);
    expect(screen.getByRole("heading", { name: /Group/ })).toBeTruthy();
  });

  it("covers the static-metadata index page", async () => {
    const mod = (await import("~/app/history/page")) as {
      metadata: { title: string };
      default: () => React.ReactNode;
    };
    expect(mod.metadata.title).toContain("Change History");
    const Page = mod.default;
    expect(() => wrap(<Page />)).not.toThrow();
  });
});

describe("CompareBuildsClient", () => {
  it("renders the net comparison for the from/to route params", async () => {
    const { default: CompareBuildsClient } =
      await import("~/app/history/compare/page.client");
    wrap(
      <CompareBuildsClient
        from={100}
        to={200}
        builds={[
          { build: 100, date: "2025-01-01" },
          { build: 200, date: "2025-02-01" },
        ]}
      />,
    );
    expect(screen.getByText("Compare builds")).toBeTruthy();
    // result header, driven by the from/to props
    expect(screen.getByText(/build 100 → build 200/)).toBeTruthy();
    // reuses the build page's New / Changed sections for the net changes
    expect(screen.getByText(/New types/)).toBeTruthy();
    expect(screen.getByText(/Changed types/)).toBeTruthy();
    // the Compare button navigates to the /history/compare/<from>/<to> route
    fireEvent.click(screen.getByText("Compare"));
  });

  it("labels type rows with the server-resolved names, without a lookup per row", async () => {
    const { default: CompareBuildsClient } =
      await import("~/app/history/compare/page.client");
    wrap(<CompareBuildsClient from={100} to={200} builds={[]} />);

    const row = (name: string) => screen.getByRole("link", { name });
    expect(row("Vexor #587")).toBeTruthy();
    // 588 has no name, so its kind labels it, followed by its id.
    expect(row("Type #588")).toBeTruthy();
    expect(typeNameLookups()).toEqual([]);
  });

  it("falls back to kind and id for every row when names are unavailable", async () => {
    mockUseQuery.mockImplementation((opts: { queryKey?: unknown[] }) =>
      opts.queryKey?.[0] === "history-compare"
        ? { data: { ...RANGE_CHANGES, names: undefined }, isLoading: false }
        : dataFor(opts),
    );
    const { default: CompareBuildsClient } =
      await import("~/app/history/compare/page.client");
    wrap(<CompareBuildsClient from={100} to={200} builds={[]} />);

    const row = (name: string) => screen.getByRole("link", { name });
    expect(row("Type #587")).toBeTruthy();
    expect(row("Type #588")).toBeTruthy();
    // Degrading must not bring the per-row lookups back.
    expect(typeNameLookups()).toEqual([]);
  });

  it("refetches a comparison that came back without its names, and keeps a complete one", async () => {
    const { default: CompareBuildsClient } =
      await import("~/app/history/compare/page.client");
    wrap(<CompareBuildsClient from={100} to={200} builds={[]} />);

    const { staleTime } =
      mockUseQuery.mock.calls
        .map(([o]) => o)
        .find((o) => o.queryKey?.[0] === "history-compare") ?? {};
    const staleFor = (data: unknown) =>
      typeof staleTime === "function"
        ? staleTime({ state: { data } })
        : staleTime;
    expect(staleFor(RANGE_CHANGES)).toBe(Infinity);
    // Kept, a names-less result would label every row by id for the session.
    expect(staleFor({ ...RANGE_CHANGES, names: undefined })).toBe(0);
    // A pair outside the history has nothing more to fetch.
    expect(staleFor(null)).toBe(Infinity);
  });

  it("renders the loading / error / not-found / empty / out-of-order states", async () => {
    const { default: CompareBuildsClient } =
      await import("~/app/history/compare/page.client");
    const builds = [
      { build: 100, date: "2025-01-01" },
      { build: 200, date: "2025-02-01" },
    ];
    const show = (result: unknown, from = 100, to = 200) => {
      mockUseQuery.mockImplementation(() => result);
      wrap(<CompareBuildsClient from={from} to={to} builds={builds} />);
    };

    show({ isLoading: true });
    expect(screen.getByText("Compare builds")).toBeTruthy(); // loader branch
    cleanup();

    show({ isError: true });
    expect(screen.getByText(/Could not load/)).toBeTruthy();
    cleanup();

    show({ data: null });
    expect(screen.getByText(/not in the tracked history/)).toBeTruthy();
    cleanup();

    show({
      data: {
        from: 100,
        to: 200,
        fromDate: "2025-01-01",
        toDate: "2025-02-01",
        changes: [],
      },
    });
    expect(screen.getByText(/Nothing changed/)).toBeTruthy();
    cleanup();

    show({ data: undefined }, 200, 100); // from > to
    expect(screen.getByText(/must be older/)).toBeTruthy();
  });

  it("wires the query function to getBuildRangeChanges", async () => {
    const { default: CompareBuildsClient } =
      await import("~/app/history/compare/page.client");
    const actions = await import("~/lib/history-actions");
    // Invoke the queryFn the component passes to useQuery.
    mockUseQuery.mockImplementation((opts: { queryFn?: () => unknown }) => {
      opts.queryFn?.();
      return { data: RANGE_CHANGES, isLoading: false };
    });
    wrap(
      <CompareBuildsClient
        from={100}
        to={200}
        builds={[{ build: 100, date: null }]}
      />,
    );
    expect(actions.getBuildRangeChanges).toHaveBeenCalledWith(100, 200);
  });

  it("covers the [from]/[to] route wrapper (metadata + page)", async () => {
    const mod =
      (await import("~/app/history/compare/[from]/[to]/page")) as unknown as {
        generateMetadata: (a: {
          params: Promise<{ from: string; to: string }>;
        }) => Promise<{ title?: string; alternates?: { canonical?: string } }>;
        default: (p: {
          params: Promise<{ from: string; to: string }>;
        }) => React.ReactNode;
      };
    const meta = await mod.generateMetadata({
      params: Promise.resolve({ from: "100", to: "200" }),
    });
    expect(meta.title).toContain("Compare builds 100");
    expect(meta.alternates?.canonical).toBe("/history/compare/100/200");
    const Page = mod.default;
    expect(() =>
      wrap(<Page params={Promise.resolve({ from: "100", to: "200" })} />),
    ).not.toThrow();
  });

  // Both segments are build numbers; a re-spelled pair is a duplicate of the
  // real comparison, and garbage used to render the bare picker at HTTP 200.
  it("refuses to canonicalise — and 404s — a non-canonical build pair", async () => {
    const mod =
      (await import("~/app/history/compare/[from]/[to]/page")) as unknown as {
        generateMetadata: (a: {
          params: Promise<{ from: string; to: string }>;
        }) => Promise<Record<string, unknown>>;
        default: (p: { params: Promise<{ from: string; to: string }> }) => {
          props: {
            children: {
              type: (p: {
                params: Promise<{ from: string; to: string }>;
              }) => Promise<unknown>;
            };
          };
        };
      };
    for (const params of [
      { from: "0100", to: "200" },
      { from: "100", to: "200.0" },
      { from: "100", to: "newest" },
    ]) {
      expect(
        await mod.generateMetadata({ params: Promise.resolve(params) }),
      ).toEqual({});
      const wrapper = mod.default({ params: Promise.resolve(params) });
      await expect(
        wrapper.props.children.type({ params: Promise.resolve(params) }),
      ).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });
});
