import "@testing-library/jest-dom/jest-globals";

import type { OnUrlUpdateFunction } from "nuqs/adapters/testing";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";

import type { TypeDogmaMeta, TypeSdeInfo } from "~/app/type/[typeId]/types";
import { computeNpcStats } from "~/lib/npcStats";
import { emptyTypeProduction } from "~/lib/production";

// ---------------------------------------------------------------------------
// next/navigation — the page client receives props directly; mock defensively.
// ---------------------------------------------------------------------------
jest.mock("next/navigation", () => ({
  useParams: () => ({ typeId: "30" }),
  useRouter: () => ({}),
  usePathname: () => "/",
}));

// ---------------------------------------------------------------------------
// Hook mocks (jest.fn declared at module scope so each test can vary data)
// ---------------------------------------------------------------------------
const mockUseSelectedCharacter = jest.fn();
const mockUseMarketPrices = jest.fn();
const mockUseFuzzworkTypeMarketStats = jest.fn();

jest.mock("@jitaspace/hooks", () => ({
  useSelectedCharacter: () => mockUseSelectedCharacter(),
  useMarketPrices: () => mockUseMarketPrices(),
  useFuzzworkTypeMarketStats: (...args: unknown[]) =>
    mockUseFuzzworkTypeMarketStats(...args),
}));

// The item's own facts and dogma are resolved on the server and passed in as
// `type` and `dogmaMeta`; so is its hero image, as `image`.
const mockUseQuery = jest.fn();
jest.mock("@tanstack/react-query", () => ({
  useQuery: (...args: unknown[]) => mockUseQuery(...args),
}));

jest.mock("@jitaspace/tiptap-eve", () => ({
  sanitizeFormattedEveString: (s: string) => s,
}));

// Stub every @jitaspace/ui export to render nothing. The Proxy factory has no
// external closure so it is hoist-safe. The page's internal links (Compare,
// type lists) render through ~/components/Link, which stays real.
jest.mock("@jitaspace/ui", () => new Proxy({}, { get: () => () => null }));

jest.mock("~/components/Compare/ItemVariations", () => ({
  ItemVariations: ({ typeId }: { typeId: number }) => (
    <div data-testid="item-variations">{`variations of ${typeId}`}</div>
  ),
}));
jest.mock("~/components/ActionIcon", () => ({
  OpenMarketWindowActionIcon: () => null,
}));
jest.mock("~/components/Breadcrumbs", () => ({
  TypeMarketBreadcrumbs: () => null,
}));
jest.mock("~/components/Breadcrumbs/TypeInventoryBreadcrumbsDisplay", () => ({
  TypeInventoryBreadcrumbsDisplay: () => null,
}));
jest.mock("~/components/Text", () => ({
  DogmaAttributeName: () => null,
  DogmaEffectName: () => null,
  GroupName: () => null,
}));
jest.mock("~/components/EveMail", () => ({
  MailMessageViewer: ({ content }: { content?: string }) => (
    <div data-testid="mail-viewer">{content}</div>
  ),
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

// ---------------------------------------------------------------------------
// Sample data
// ---------------------------------------------------------------------------
const TYPE: TypeSdeInfo = {
  typeId: 30,
  name: "Tritanium",
  description: "A common mineral.",
  published: true,
  group: { id: 18, name: "Mineral" },
  category: { id: 4, name: "Material" },
  marketGroup: { id: 1031, name: "Raw Materials" },
  capacity: null,
  mass: 1,
  radius: 1,
  volume: 0.01,
  packagedVolume: 0.01,
  portionSize: 100,
};

interface TypePageProps {
  type?: TypeSdeInfo;
  image?: { url: string; isLarge: boolean };
  dogmaMeta?: TypeDogmaMeta;
  variations?: {
    typeId: number;
    name: string;
    categoryId: number;
    metaLevel?: number;
  }[];
  npcStats?: unknown;
  production?: unknown;
}

/**
 * Attributes 4 and 161 sit in category 7 ("Armor"); 999 is uncategorized.
 * Effect 11 is Passive (effect category 0), effect 12 Online (4).
 */
const DEFAULT_DOGMA_META: TypeDogmaMeta = {
  attributes: {
    4: { value: 100, categoryId: 7 },
    161: { value: 0.01, categoryId: 7 },
    999: { value: 5 },
  },
  unitSymbols: {},
  categoryNames: { 7: "Armor" },
  effects: {
    11: {
      isDefault: true,
      name: "Low power",
      description: { text: "Requires a low power slot", source: "ccp" },
      categoryId: 0,
    },
    12: {
      isDefault: false,
      name: "trackingSpeedBonusEffectLasers",
      description: {
        text: "Increases the Turret Tracking of lasers.",
        source: "ai",
      },
      categoryId: 4,
    },
  },
  effectCategories: {
    0: {
      effectCategoryId: 0,
      name: "dgmEffPassive",
      customName: "Passive",
      customDescription: "Always applies.",
    },
    4: {
      effectCategoryId: 4,
      name: "dgmEffOnline",
      customName: "Online",
      customDescription: null,
    },
  },
};

// Require the page lazily so the jest.mock(...) factories above are active
// before the module (and its transitively-mocked deps) are evaluated.
function getPage(): React.ComponentType<TypePageProps> {
  return require("~/app/type/[typeId]/page.client").default;
}

const HERO_IMAGE_URL = "https://icons.jita.space/types/34/icon?size=128";

function renderPage(
  props: TypePageProps = {},
  adapter: { searchParams?: string; onUrlUpdate?: OnUrlUpdateFunction } = {},
) {
  const TypePage = getPage();
  return render(
    <MantineProvider>
      <TypePage
        type={TYPE}
        image={{ url: HERO_IMAGE_URL, isLarge: false }}
        dogmaMeta={DEFAULT_DOGMA_META}
        {...props}
      />
    </MantineProvider>,
    // The active tab is nuqs-backed; hasMemory lets tab clicks round-trip.
    { wrapper: withNuqsTestingAdapter({ hasMemory: true, ...adapter }) },
  );
}

function clickTab(name: RegExp) {
  fireEvent.click(screen.getByRole("tab", { name }));
}

describe("Type page (client)", () => {
  beforeEach(() => {
    mockUseSelectedCharacter.mockReset();
    mockUseMarketPrices.mockReset();
    mockUseFuzzworkTypeMarketStats.mockReset();
    mockUseQuery.mockReset();

    // Defaults exercised by the "full data" path.
    mockUseSelectedCharacter.mockReturnValue({ characterId: 123 });
    mockUseMarketPrices.mockReturnValue({
      data: {
        30: { average_price: 6.5, adjusted_price: 7.25 },
      },
    });
    mockUseFuzzworkTypeMarketStats.mockReturnValue({
      data: {
        buy: { percentile: 5 },
        sell: { percentile: 7 },
      },
    });

    // The tabs' own queries.
    mockUseQuery.mockReturnValue({ data: [] });
  });

  it("has a Production tab only for items something makes", () => {
    const { unmount } = renderPage();
    expect(screen.queryByRole("tab", { name: "Production" })).toBeNull();
    unmount();

    renderPage({
      production: {
        ...emptyTypeProduction,
        compressedFrom: [1230],
        names: { 1230: "Veldspar" },
      },
    });
    clickTab(/Production/);
    expect(
      screen.getByRole("heading", { name: "Compressed from" }),
    ).toBeInTheDocument();
  });

  it("shows the image the server picked, larger when it is a render", () => {
    const { unmount } = renderPage();
    const icon = screen.getByRole("img", { name: "Tritanium" });
    expect(icon).toHaveAttribute("src", HERO_IMAGE_URL);
    const iconWidth = icon.style.width;
    unmount();

    renderPage({ image: { url: HERO_IMAGE_URL, isLarge: true } });
    expect(screen.getByRole("img", { name: "Tritanium" }).style.width).not.toBe(
      iconWidth,
    );
  });

  it("renders the hero and overview tab with full data", () => {
    renderPage();

    // Title (in the hero).
    expect(screen.getAllByText("Tritanium").length).toBeGreaterThanOrEqual(1);

    // Identity & Classification cards.
    expect(screen.getByText("Identity & Classification")).toBeInTheDocument();
    expect(screen.getByText("Type ID")).toBeInTheDocument();
    expect(screen.getByText("Group")).toBeInTheDocument();
    expect(screen.getByText("Category")).toBeInTheDocument();
    expect(screen.getByText("Market Group")).toBeInTheDocument();
    expect(screen.getByText("Published")).toBeInTheDocument();

    // Properties cards (only those with values defined). "Volume" also
    // appears as a hero quick-stat, so allow more than one match.
    expect(screen.getByText("Properties")).toBeInTheDocument();
    expect(screen.getAllByText("Volume").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Mass")).toBeInTheDocument();

    // External resource links (always shown in the hero).
    expect(screen.getByRole("link", { name: /EVE Ref/i })).toHaveAttribute(
      "href",
      "https://www.everef.net/type/30",
    );
    expect(screen.getByRole("link", { name: /EVE Tycoon/i })).toHaveAttribute(
      "href",
      "https://evetycoon.com/market/30",
    );

    // The EVE Workbench fits link is ship-only; this type is category 4.
    expect(
      screen.queryByRole("link", { name: /EVE Workbench/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the EVE Workbench fits link only for ships (category 6)", () => {
    renderPage({ type: { ...TYPE, category: { id: 6, name: "Ship" } } });

    expect(
      screen.getByRole("link", { name: /EVE Workbench/i }),
    ).toHaveAttribute("href", "https://eveworkbench.com/fits?ship=30");
  });

  it("offers Compare for comparable items, and Variations when there are some", () => {
    renderPage(
      {
        type: { ...TYPE, category: { id: 7, name: "Module" } },
        variations: [
          { typeId: 29, name: "Base", categoryId: 7, metaLevel: 0 },
          { typeId: 30, name: "Variant", categoryId: 7, metaLevel: 5 },
        ],
      },
      { searchParams: "?tab=variations" },
    );
    expect(screen.getByRole("tab", { name: /Variations/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByTestId("item-variations")).toHaveTextContent(
      "variations of 30",
    );
    expect(screen.getByRole("link", { name: /^Compare$/ })).toHaveAttribute(
      "href",
      "/compare?types=30",
    );
  });

  it("hides Variations without other versions, and Compare for materials", () => {
    renderPage({
      variations: [{ typeId: 30, name: "Only", categoryId: 4 }],
    });
    expect(
      screen.queryByRole("tab", { name: /Variations/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^Compare$/ }),
    ).not.toBeInTheDocument();
  });

  it("exposes Overview, Attributes and Market tabs for full data", () => {
    renderPage();
    expect(screen.getByRole("tab", { name: /Overview/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Attributes/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Market/ })).toBeInTheDocument();
  });

  it("shows Jita market statistics on the Market tab", () => {
    renderPage();
    clickTab(/Market/);

    expect(screen.getByText("Jita / The Forge")).toBeInTheDocument();
    expect(screen.getByText("Jita Buy")).toBeInTheDocument();
    expect(screen.getByText("Jita Split")).toBeInTheDocument();
    // "Jita Sell" also appears as a hero quick-stat.
    expect(screen.getAllByText("Jita Sell").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Average Price")).toBeInTheDocument();
    expect(screen.getByText("Adjusted Price")).toBeInTheDocument();
  });

  it("opens the tab named by the ?tab= query parameter on first render", () => {
    renderPage({}, { searchParams: "?tab=market" });

    // The Market panel is active without any click, so its content is shown.
    // (keepMounted is false, so only the active panel renders.)
    expect(screen.getByText("Jita / The Forge")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Market/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  // The bug this migration fixes: clicking a tab used to leave the URL stale,
  // so you could not link someone to the tab you were looking at.
  it("writes the active tab to the URL when a tab is clicked", async () => {
    const onUrlUpdate = jest.fn<OnUrlUpdateFunction>();
    renderPage({}, { onUrlUpdate });

    clickTab(/Market/);

    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    expect(onUrlUpdate.mock.calls.at(-1)![0].queryString).toBe("?tab=market");
  });

  // clearOnDefault: returning to Overview should drop the param entirely.
  it("removes the tab param when returning to the default tab", async () => {
    const onUrlUpdate = jest.fn<OnUrlUpdateFunction>();
    renderPage({}, { searchParams: "?tab=market", onUrlUpdate });

    clickTab(/Overview/);

    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    expect(onUrlUpdate.mock.calls.at(-1)![0].queryString).toBe("");
  });

  it("shows an NPC's combat figures on a Combat tab, linkable by ?tab=combat", () => {
    const npcStats = computeNpcStats(
      new Map([
        [9, 10450],
        [263, 41800],
        [271, 0.32],
        [51, 5000],
        [64, 80],
        [114, 6],
        [118, 6],
      ]),
    );
    renderPage({ npcStats }, { searchParams: "?tab=combat" });
    expect(screen.getByRole("tab", { name: /Combat/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Offense & Defense")).toBeInTheDocument();
    // 6 EM + 6 thermal, times the damage multiplier of 80.
    expect(screen.getByText("960")).toBeInTheDocument();
  });

  it("has no Combat tab for a type that is not an NPC", () => {
    renderPage({}, { searchParams: "?tab=combat" });
    expect(
      screen.queryByRole("tab", { name: /Combat/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Overview/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("falls back to the Overview tab for an unknown ?tab= value", () => {
    renderPage({}, { searchParams: "?tab=bogus" });

    // Overview content is shown and remains the selected tab.
    expect(screen.getByText("Identity & Classification")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Overview/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("groups attributes by category (with an 'Other' bucket) on the Attributes tab", () => {
    renderPage();
    clickTab(/Attributes/);

    // The section heading shares the label with the tab.
    expect(screen.getAllByText("Attributes").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Armor")).toBeInTheDocument();
    expect(screen.getByText("Other")).toBeInTheDocument();
    expect(screen.getByText("Effects")).toBeInTheDocument();
  });

  it("groups effects by effect category, in category-id order", () => {
    renderPage();
    clickTab(/Attributes/);

    const passive = screen.getByText("Passive");
    const online = screen.getByText("Online");
    expect(
      passive.compareDocumentPosition(online) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Each effect sits under its own category's heading.
    const lowPower = screen.getByText("Low power");
    const tracking = screen.getByText("trackingSpeedBonusEffectLasers");
    expect(
      passive.compareDocumentPosition(lowPower) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      lowPower.compareDocumentPosition(online) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      online.compareDocumentPosition(tracking) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("names no effect group when there is no category data at all", () => {
    renderPage({
      dogmaMeta: { ...DEFAULT_DOGMA_META, effects: {}, effectCategories: {} },
    });
    clickTab(/Attributes/);
    // Only the attributes' uncategorized bucket is called "Other".
    expect(screen.getAllByText("Other")).toHaveLength(1);
  });

  it("describes each effect under its name, labelling ours as AI", () => {
    renderPage();
    clickTab(/Attributes/);

    // Names live in DogmaEffectAnchor, which this suite stubs out; the
    // server-side test covers them. The descriptions sit outside the link.
    expect(screen.getByText("Requires a low power slot")).toBeInTheDocument();
    expect(
      screen.getByText("Increases the Turret Tracking of lasers."),
    ).toBeInTheDocument();
    // Only our own text carries the badge; CCP's does not.
    expect(screen.getAllByText("AI")).toHaveLength(1);
  });

  it("sorts categories numerically and places the uncategorized bucket last", () => {
    renderPage({
      dogmaMeta: {
        attributes: {
          4: { value: 1, categoryId: 9 },
          50: { value: 2, categoryId: 3 },
          999: { value: 3 },
        },
        unitSymbols: {},
        categoryNames: { 3: "Fitting", 9: "Required Skills" },
        effects: {},
        effectCategories: {},
      },
    });
    clickTab(/Attributes/);

    const fitting = screen.getByText("Fitting"); // category 3
    const skills = screen.getByText("Required Skills"); // category 9
    const other = screen.getByText("Other"); // uncategorized

    // Numeric order: category 3 before category 9, uncategorized last.
    expect(
      fitting.compareDocumentPosition(skills) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      skills.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("falls back to a generated category label when the name is missing", () => {
    renderPage({
      dogmaMeta: {
        attributes: { 4: { value: 1, categoryId: 7 } },
        unitSymbols: {},
        // No name for category 7 -> the page generates "Category 7".
        categoryNames: {},
        effects: {},
        effectCategories: {},
      },
    });
    clickTab(/Attributes/);
    expect(screen.getByText("Category 7")).toBeInTheDocument();
  });

  it("shows the description and classification on the Overview tab", () => {
    renderPage();
    expect(screen.getByTestId("mail-viewer")).toHaveTextContent(
      "A common mineral.",
    );
    expect(screen.getAllByText("Mineral").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Material").length).toBeGreaterThan(0);
    expect(screen.getByText("Raw Materials")).toBeInTheDocument();
    expect(screen.getByText("Yes")).toBeInTheDocument();
  });

  it("opens Overview for old links to the former Description tab", () => {
    renderPage({}, { searchParams: "?tab=description" });
    expect(screen.getByRole("tab", { name: /Overview/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByTestId("mail-viewer")).toBeInTheDocument();
  });

  it("hides the tabs and sections an item has no data for", () => {
    mockUseSelectedCharacter.mockReturnValue(null);
    mockUseMarketPrices.mockReturnValue({ data: {} });
    mockUseFuzzworkTypeMarketStats.mockReturnValue({ data: null });

    renderPage({
      type: { ...TYPE, description: "", published: false, marketGroup: null },
      dogmaMeta: {
        attributes: {},
        unitSymbols: {},
        categoryNames: {},
        effects: {},
        effectCategories: {},
      },
    });

    expect(screen.getByText("Identity & Classification")).toBeInTheDocument();
    expect(screen.getByText("Unpublished")).toBeInTheDocument();
    expect(screen.queryByText("Description")).not.toBeInTheDocument();
    expect(screen.queryByText("Market Group")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("tab", { name: /Attributes/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("tab", { name: /Market/ }),
    ).not.toBeInTheDocument();
  });
});
