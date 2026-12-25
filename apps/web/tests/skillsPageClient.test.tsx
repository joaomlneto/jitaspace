import "@testing-library/jest-dom/jest-globals";

import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";

import {
  CATALOG,
  GUNNERY,
  NAVIGATION,
  NOW,
  queued,
  skill,
  SMALL_HYBRID,
} from "./skillsFixtures";

const mockCharacter = jest.fn();
const mockSkills = jest.fn();
const mockQueue = jest.fn();
const mockAttributes = jest.fn();

jest.mock("@jitaspace/hooks", () => ({
  useSelectedCharacter: () => mockCharacter(),
  useCharacterSkills: () => mockSkills(),
  useCharacterSkillQueue: () => mockQueue(),
  useCharacterAttributes: () => mockAttributes(),
}));
jest.mock("@jitaspace/eve-components", () => ({
  EveEntityName: ({ entityId }: { entityId?: number }) => (
    <span>{`entity-${entityId}`}</span>
  ),
}));
jest.mock("@jitaspace/ui", () => ({
  CharacterAvatar: () => null,
  SkillBar: () => null,
}));
jest.mock(
  "@jitaspace/eve-icons",
  () => new Proxy({}, { get: () => () => null }),
);
jest.mock("~/components/ScopeGuard", () => ({
  ScopeGuard: ({ children }: { children?: React.ReactNode }) => children,
  scopeGuardFeature: () => undefined,
}));
jest.mock("~/lib/useNow", () => ({ useNow: () => NOW }));

const loaded = (data: unknown) => ({
  data: { data },
  error: null,
  isPending: false,
  isError: false,
});
const pending = {
  data: undefined,
  error: null,
  isPending: true,
  isError: false,
};
const failed = (message: string) => ({
  data: undefined,
  error: new Error(message),
  isPending: false,
  isError: true,
});

const ATTRIBUTES = {
  charisma: 17,
  intelligence: 21,
  memory: 22,
  perception: 27,
  willpower: 24,
};

function renderPage(searchParams = "") {
  const Page = require("~/app/skills/page.client").default;
  return render(
    <MantineProvider env="test">
      <Page catalog={CATALOG} />
    </MantineProvider>,
    { wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true }) },
  );
}

const bodyRows = () =>
  screen
    .getAllByRole("row")
    .filter((row) => row.querySelector("td"))
    .map((row) => row.textContent);

const statOf = (label: string) =>
  screen.getByText(label, { selector: "p" }).parentElement;

describe("Skills page", () => {
  beforeEach(() => {
    mockCharacter.mockReturnValue({ characterId: 90000001 });
    mockSkills.mockReturnValue(
      loaded({
        total_sp: 5_000_000,
        unallocated_sp: 12345,
        skills: [
          skill(GUNNERY, 5, 256000, 3),
          skill(SMALL_HYBRID, 3, 16000),
          skill(NAVIGATION, 0, 0),
        ],
      }),
    );
    mockQueue.mockReturnValue(
      loaded([
        queued({ startsIn: -1, endsIn: 1 }),
        queued({
          queue_position: 1,
          finished_level: 5,
          startsIn: 1,
          endsIn: 49,
        }),
      ]),
    );
    mockAttributes.mockReturnValue(loaded(ATTRIBUTES));
  });

  it("sums the character up: points, skills, attributes and remap", () => {
    renderPage();
    expect(screen.getByText("entity-90000001")).toBeInTheDocument();
    // ESI's total plus the 37,255 points gained in the skill training now.
    expect(statOf("Skill points")).toHaveTextContent("5,037,255");
    expect(statOf("Unallocated")).toHaveTextContent("12,345");
    expect(statOf("Skills trained")).toHaveTextContent("2");
    expect(statOf("At level V")).toHaveTextContent("1");
    expect(statOf("Perception")).toHaveTextContent("27");
    expect(statOf("Neural remap")).toHaveTextContent("Available");
  });

  it("says when the next remap is ready, and what is left over", () => {
    mockAttributes.mockReturnValue(
      loaded({
        ...ATTRIBUTES,
        accrued_remap_cooldown_date: "2026-12-26T15:00:00Z",
        last_remap_date: "2025-12-26T15:00:00Z",
        bonus_remaps: 1,
      }),
    );
    renderPage();
    expect(statOf("Neural remap")).toHaveTextContent("in 2d 3h");
    expect(
      screen.getByText("Last remapped on 2025-12-26 · 1 bonus remap available"),
    ).toBeInTheDocument();
  });

  it("shows what trains now and when the queue ends", () => {
    renderPage();
    expect(
      screen.getByText("Small Hybrid Turret IV", { selector: "a" }),
    ).toHaveAttribute("href", `/type/${SMALL_HYBRID}`);
    expect(
      screen.getByText("Finishes in 1h 0m (2026-12-24 13:00 EVE time)"),
    ).toBeInTheDocument();
    expect(screen.getByText("2 levels in the queue")).toBeInTheDocument();
    expect(screen.getByText("Queue ends in 2d 1h")).toBeInTheDocument();
  });

  it.each([
    [loaded([]), "No skill in training"],
    [loaded([queued()]), "Training is paused"],
    [failed("boom"), "Training queue unavailable"],
  ])("explains an idle queue", (queue, title) => {
    mockQueue.mockReturnValue(queue);
    renderPage();
    expect(screen.getByText(title)).toBeInTheDocument();
  });

  it("lists every skill, the most trained first", () => {
    renderPage();
    const rows = bodyRows();
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain("Gunnery");
    expect(rows[0]).toContain("III active");
    expect(rows[1]).toContain("Training");
    expect(rows[2]).toContain("Injected");
  });

  it("narrows the table to a group, and back", async () => {
    renderPage();
    const tiles = within(screen.getByRole("group", { name: "Skill groups" }));
    const tile = tiles.getByRole("button", { name: /Navigation Skills/ });
    await userEvent.click(tile);
    await waitFor(() => expect(bodyRows()).toHaveLength(1));
    expect(tile).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(tile);
    await waitFor(() => expect(bodyRows()).toHaveLength(3));
  });

  it("reads the group and filter from the URL, ignoring unknown groups", () => {
    renderPage("?group=255&show=maxed");
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByRole("radio", { name: "Level V" })).toBeChecked();
  });

  it("ignores a group with no skills", () => {
    renderPage("?group=1");
    expect(bodyRows()).toHaveLength(3);
  });

  it("filters to the queued skills", async () => {
    renderPage();
    await userEvent.click(screen.getByRole("radio", { name: "In queue" }));
    await waitFor(() => expect(bodyRows()).toHaveLength(1));
  });

  it("lists the queue in order under its own tab", async () => {
    mockQueue.mockReturnValue(
      loaded([
        queued({
          skill_id: GUNNERY,
          finished_level: 5,
          startsIn: -5,
          endsIn: -1,
        }),
        queued({ queue_position: 1, startsIn: -1, endsIn: 1 }),
        queued({
          queue_position: 2,
          finished_level: 5,
          startsIn: 1,
          endsIn: 49,
        }),
      ]),
    );
    renderPage();
    await userEvent.click(
      screen.getByRole("tab", { name: "Training queue (2)" }),
    );
    await waitFor(() => expect(bodyRows()).toHaveLength(2));
    const rows = bodyRows();
    expect(rows[0]).toContain("Small Hybrid Turret IV");
    expect(rows[0]).toContain("Training now");
    // Numbered from what is left, not from the finished entry.
    expect(rows[0]).toMatch(/^1Small/);
    expect(rows[1]).toContain("Small Hybrid Turret V");
    expect(rows[1]).toContain("2d 0h");
    expect(
      screen.getByText(/1 level has finished since this character/),
    ).toBeInTheDocument();
  });

  it("says why the queue tab is empty", () => {
    mockQueue.mockReturnValue(failed("boom"));
    renderPage("?tab=queue");
    expect(
      screen.getByText("The training queue could not be loaded."),
    ).toBeInTheDocument();
  });

  it("names what could not be loaded, and dashes its figures", () => {
    mockSkills.mockReturnValue(failed("timeout"));
    mockAttributes.mockReturnValue(failed("forbidden"));
    renderPage();
    expect(screen.getByText("Skills: timeout")).toBeInTheDocument();
    expect(screen.getByText("Attributes: forbidden")).toBeInTheDocument();
    expect(statOf("Skill points")).toHaveTextContent("—");
    // Nothing may claim the skills are untrained.
    expect(
      screen.getByText("The skills could not be loaded."),
    ).toBeInTheDocument();
    const tiles = within(screen.getByRole("group", { name: "Skill groups" }));
    expect(tiles.queryByText(/SP$|\d \//)).not.toBeInTheDocument();
  });

  it("holds its place while loading", () => {
    mockSkills.mockReturnValue(pending);
    mockQueue.mockReturnValue(pending);
    mockAttributes.mockReturnValue(pending);
    renderPage();
    expect(screen.queryByText("No skill in training")).not.toBeInTheDocument();
    expect(statOf("Skill points")).not.toHaveTextContent("0");
  });

  it("shows only the title without a character", () => {
    mockCharacter.mockReturnValue(null);
    renderPage();
    expect(
      screen.getByRole("heading", { level: 1, name: "Skills" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });
});
