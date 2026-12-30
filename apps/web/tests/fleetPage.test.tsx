import "@testing-library/jest-dom/jest-globals";

import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

import type * as PageModule from "../app/fleet/page.client";
import type * as StoreModule from "../components/Fleet/fleetStore";
import type { FleetShare } from "~/lib/fleet/share";
import type { FleetSyncUpdate } from "~/lib/fleet/syncClient";

const BOSS = 1;
const ALICE = 2;
const BOB = 3;
const FLEET = 100;
const ALL_SCOPES = [
  "esi-fleets.read_fleet.v1",
  "esi-location.read_online.v1",
  "esi-location.read_ship_type.v1",
  "esi-location.read_location.v1",
  "esi-skills.read_skills.v1",
  "esi-fittings.read_fittings.v1",
  "esi-fittings.write_fittings.v1",
];

const NAMES: Record<string, string> = {
  [BOSS]: "Kara",
  [ALICE]: "Alice",
  [BOB]: "Bob",
  587: "Rifter",
  603: "Merlin",
  3329: "Minmatar Frigate",
};
const mockName = (id?: number | string) => NAMES[String(id)] ?? `#${id}`;

const mockFleets = jest.fn<() => unknown>();
const mockFleet = jest.fn<(...args: unknown[]) => unknown>();
let mockCharacters: Record<number, unknown> = {};
jest.mock("@jitaspace/hooks", () => ({
  FLEET_SCOPE: "esi-fleets.read_fleet.v1",
  useCharacterFleets: () => mockFleets(),
  useFleet: (...args: unknown[]) => mockFleet(...args),
  useAccessToken: ({ characterId }: { characterId: number }) => ({
    accessToken: `token-${characterId}`,
    authHeaders: {},
  }),
  useTypes: () => ({ data: { 587: { name: "Rifter", group_id: 25 } } }),
  useCharacterSkills: () => ({ data: { data: { skills: [] } } }),
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ characters: mockCharacters }),
  useAuthStoreHasHydrated: () => true,
  useSelectedCharacter: () => Object.values(mockCharacters)[0] ?? null,
  useEsiNameLookup: (entries: { id: number }[]) =>
    Object.fromEntries(
      entries.map(({ id }) => [id, { value: { name: mockName(id) } }]),
    ),
  useMultipleCharacterFittings: () => ({
    data: [
      {
        subjectId: ALICE,
        fitting_id: 7,
        name: "Brawl",
        ship_type_id: 587,
        items: [{ type_id: 2, flag: "HiSlot0", quantity: 1 }],
      },
    ],
    isLoading: false,
  }),
}));
const mockSaveFit = jest.fn();
jest.mock("@jitaspace/esi-client", () => ({
  useGetCharactersCharacterIdLocation: () => ({
    data: { data: { solar_system_id: 30000142 } },
  }),
  useGetCharactersCharacterIdShip: () => ({
    data: { data: { ship_type_id: 603, ship_name: "Pointy" } },
  }),
  useGetCharactersCharacterIdOnline: () => ({
    data: { data: { online: true } },
  }),
  usePostCharactersCharacterIdFittings: () => ({ mutate: mockSaveFit }),
}));
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: [{ skillId: 3329, from: 1, to: 2 }] }),
  useQueries: ({ queries }: { queries: unknown[] }) =>
    queries.map(() => ({ data: { 3329: 2 } })),
}));
jest.mock("@jitaspace/eve-components", () => {
  const named = ({
    entityId,
    typeId,
    solarSystemId,
  }: Record<string, number>) => (
    <span>{mockName(entityId ?? typeId ?? solarSystemId)}</span>
  );
  return {
    EveEntityName: named,
    TypeName: named,
    SolarSystemName: named,
    StationName: named,
    EveEntityAvatar: () => null,
    TypeAvatar: () => null,
  };
});
jest.mock("~/components/Badge", () => ({
  SolarSystemSecurityStatusBadge: () => null,
}));
jest.mock("~/components/Text", () => ({
  GroupName: ({ groupId }: { groupId: number }) => <span>Class {groupId}</span>,
}));
jest.mock("~/components/EveMail", () => ({
  MailMessageViewer: ({ content }: { content: string }) => <p>{content}</p>,
}));
const mockLogin = jest.fn();
jest.mock("~/lib/eveOnlineLogin", () => ({
  loginWithEveOnline: (...args: unknown[]) => mockLogin(...args),
}));
jest.mock("~/components/ScopeGuard", () => ({
  ScopeGuard: ({ children }: { children: ReactNode }) => children,
  scopeGuardFeature: () => undefined,
}));
jest.mock("~/config/apps", () => ({ characterApps: {} }));
const mockOpenModal = jest.fn();
jest.mock("@mantine/modals", () => ({
  openContextModal: (...args: unknown[]) => mockOpenModal(...args),
}));

// It has tests of its own, in fleetWaitlist.test.tsx.
jest.mock("../components/FleetWaitlist/WaitlistPanel", () => ({
  WaitlistPanel: ({ leaderId }: { leaderId: number }) => (
    <p>Waitlist run by {mockName(leaderId)}</p>
  ),
}));

interface StartedSync {
  characterId: number;
  direct: boolean;
  onUpdate: (update: FleetSyncUpdate) => void;
  setShare: jest.Mock<(share: FleetShare) => void>;
  stop: jest.Mock;
}
let mockSyncs: StartedSync[] = [];
jest.mock("~/lib/fleet/syncClient", () => ({
  startFleetSync: (
    options: Pick<StartedSync, "characterId" | "direct" | "onUpdate">,
  ) => {
    const sync = { ...options, setShare: jest.fn(), stop: jest.fn() };
    mockSyncs.push(sync);
    return { ...sync, withdraw: jest.fn() };
  },
}));

const { useFleetSession, useFleetSettings } =
  require("../components/Fleet/fleetStore") as typeof StoreModule;
const FleetPage = (require("../app/fleet/page.client") as typeof PageModule)
  .default;

const membership = (characterId: number, fleetId = FLEET) => ({
  characterId,
  fleet: {
    fleet_id: fleetId,
    fleet_boss_id: BOSS,
    role: characterId === BOSS ? "fleet_commander" : "squad_member",
    wing_id: 10,
    squad_id: 20,
  },
});
const signIn = (ids: number[], scp = ALL_SCOPES) => {
  mockCharacters = Object.fromEntries(
    ids.map((id) => [id, { characterId: id, accessTokenPayload: { scp } }]),
  );
};
const show = (...memberships: ReturnType<typeof membership>[]) => {
  mockFleets.mockReturnValue({
    memberships,
    characterIds: Object.keys(mockCharacters).map(Number),
    errors: [],
    isPending: false,
  });
  return render(<FleetPage />, {
    wrapper: ({ children }) => (
      <MantineProvider env="test">{children}</MantineProvider>
    ),
  });
};
const lastShare = (sync = mockSyncs.at(-1)) =>
  sync?.setShare.mock.lastCall?.[0];
const hear = (entries: FleetSyncUpdate["entries"]) =>
  act(() => {
    mockSyncs.at(-1)?.onUpdate({ entries, links: [], error: null });
  });
const settings = useFleetSettings.getInitialState();

beforeEach(() => {
  mockSyncs = [];
  mockLogin.mockReset();
  mockOpenModal.mockReset();
  mockSaveFit.mockReset();
  mockFleet.mockReset().mockReturnValue({ isLoading: false, error: null });
  useFleetSettings.setState(settings, true);
  useFleetSession.setState({ statuses: {}, exchanges: {} });
  signIn([ALICE]);
});

describe("Fleet page", () => {
  it("says so when no character is in a fleet", () => {
    show();
    expect(screen.getByText("Not in a fleet")).toBeInTheDocument();
    expect(mockSyncs).toEqual([]);
  });

  it("shares nothing until the pilot agrees, then only what is ticked", () => {
    show(membership(ALICE));
    expect(lastShare()).toEqual({});

    fireEvent.click(screen.getByRole("switch", { name: /Share my info/ }));
    expect(lastShare()).toEqual({
      pilot: {
        audience: "leaders",
        online: true,
        ship: { typeId: 603, name: "Pointy" },
        location: { solarSystemId: 30000142 },
        fitChecks: {},
      },
    });

    fireEvent.click(screen.getByRole("checkbox", { name: "Location" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Ship" }));
    fireEvent.click(
      screen.getByRole("radio", { name: "Everyone in the fleet" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Not ready" }));
    expect(lastShare()).toEqual({
      pilot: {
        audience: "fleet",
        status: "not_ready",
        online: true,
        fitChecks: {},
      },
    });
  });

  it("does not carry the consent over to another fleet", () => {
    act(() => useFleetSettings.getState().setSharing(FLEET));
    show(membership(ALICE, 200));
    expect(
      screen.getByRole("switch", { name: /Share my info/ }),
    ).not.toBeChecked();
    expect(lastShare()).toEqual({});
  });

  it("asks ESI about the fleet only when the boss is the user's own", () => {
    show(membership(ALICE));
    expect(mockFleet).toHaveBeenLastCalledWith(undefined, undefined);
    expect(
      screen.getByText("You see what the fleet shares with you"),
    ).toBeInTheDocument();
  });

  it("shows the boss everyone, and passes on the structure once sharing", () => {
    signIn([BOSS]);
    mockFleet.mockReturnValue({
      settings: { motd: "o7", is_free_move: true },
      members: [BOSS, BOB].map((id) => ({
        character_id: id,
        role: "squad_member",
        wing_id: 10,
        squad_id: 20,
        ship_type_id: 587,
        solar_system_id: 30000142,
        takes_fleet_warp: true,
        join_time: "2026-12-24T12:00:00Z",
      })),
      wings: [
        { id: 10, name: "Wing 1", squads: [{ id: 20, name: "Squad 1" }] },
      ],
      isLoading: false,
      error: null,
    });
    show(membership(BOSS));
    expect(mockFleet).toHaveBeenLastCalledWith(FLEET, BOSS);
    expect(screen.getByText("Bob")).toBeInTheDocument();
    expect(screen.getByText("o7")).toBeInTheDocument();
    expect(lastShare()).toEqual({});

    fireEvent.click(screen.getByRole("switch", { name: /Share my info/ }));
    expect(lastShare()?.roster?.members.map((m) => m.characterId)).toEqual([
      BOSS,
      BOB,
    ]);
  });

  it("lists what other pilots share", () => {
    show(membership(ALICE));
    hear([
      {
        characterId: BOB,
        share: {
          pilot: {
            audience: "fleet",
            status: "ready",
            online: false,
            ship: { typeId: 587, name: "Bobmobile" },
          },
        },
      },
    ]);
    const row = screen.getByText("Bobmobile").closest("tr");
    expect(row).not.toBeNull();
    const cells = within(row as HTMLElement);
    expect(cells.getByText("Bob")).toBeInTheDocument();
    expect(cells.getByText("Ready")).toBeInTheDocument();
    expect(cells.getByText("Offline")).toBeInTheDocument();
  });

  it("groups hulls by class, and opens who is flying one", async () => {
    show(membership(ALICE));
    hear([
      {
        characterId: BOB,
        share: {
          pilot: {
            audience: "fleet",
            ship: { typeId: 587, name: "Bobmobile" },
          },
        },
      },
    ]);
    expect(screen.getByText("Class 25")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Rifter$/ }));
    const pilots = await screen.findByRole("dialog");
    expect(within(pilots).getByText("Bob")).toBeInTheDocument();
    expect(within(pilots).queryByText("Alice")).not.toBeInTheDocument();
  });

  it("copies what is left to train, as EVE reads a skill plan", async () => {
    const writeText = jest.fn((_text: string) => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    show(membership(ALICE));
    hear([
      {
        characterId: BOB,
        share: { fits: [{ id: "1", name: "K", shipTypeId: 587, items: [] }] },
      },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Copy skill plan" }));
    expect(writeText).toHaveBeenCalledWith(
      "Minmatar Frigate 1\nMinmatar Frigate 2",
    );
    expect(await screen.findByText(/^Copied/)).toBeInTheDocument();
  });

  it("posts a saved fit, and takes it back", () => {
    show(membership(ALICE));
    fireEvent.click(screen.getByPlaceholderText("Pick a fitting"));
    fireEvent.click(screen.getByText("Brawl (Rifter)"));
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    expect(lastShare()).toEqual({
      fits: [
        {
          id: "7",
          name: "Brawl",
          shipTypeId: 587,
          items: [{ typeId: 2, flag: "HiSlot0", quantity: 1 }],
        },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(lastShare()).toEqual({});
  });

  it("checks another pilot's fit, tells who can fly it, and saves it", () => {
    act(() => useFleetSettings.getState().setSharing(FLEET));
    show(membership(ALICE));
    hear([
      {
        characterId: BOB,
        share: {
          fits: [{ id: "1", name: "Kiter", shipTypeId: 587, items: [] }],
          pilot: {
            audience: "fleet",
            fitChecks: { [`${BOB}/1`]: { canFly: true, missingSkills: 0 } },
          },
        },
      },
    ]);
    expect(screen.getByText(/cannot fly this yet/)).toHaveTextContent(
      "Missing: Minmatar Frigate 2 (has 0)",
    );
    expect(
      screen.getByText("1 of the 2 pilots sharing this can fly it"),
    ).toBeInTheDocument();
    // The verdict goes out; the skills behind it do not.
    expect(lastShare()?.pilot?.fitChecks).toEqual({
      [`${BOB}/1`]: { canFly: false, missingSkills: 1 },
    });

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(mockOpenModal).toHaveBeenCalledWith(
      expect.objectContaining({ modal: "fitting" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Save to EVE" }));
    expect(mockSaveFit).toHaveBeenCalledWith(
      expect.objectContaining({ character_id: ALICE }),
      expect.anything(),
    );
  });

  it("reconnects when the pilot switches to direct connections", () => {
    show(membership(ALICE));
    expect(mockSyncs[0]?.direct).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: /Directly between/ }));
    expect(mockSyncs[0]?.stop).toHaveBeenCalled();
    expect(mockSyncs.at(-1)?.direct).toBe(true);
    expect(screen.getByText(/No one else in the fleet/)).toBeInTheDocument();
    act(() => {
      mockSyncs.at(-1)?.onUpdate({
        entries: [],
        links: [
          { characterId: BOB, state: "open" },
          { characterId: BOSS, state: "failed" },
        ],
        error: "unavailable",
      });
    });
    expect(
      screen.getByText(/1 connected, 0 connecting, 1 failed/),
    ).toBeInTheDocument();
    expect(screen.getByText(/could not be reached/)).toBeInTheDocument();
  });

  it("asks for missing access without giving up what was granted", () => {
    signIn([ALICE], ["esi-fleets.read_fleet.v1"]);
    act(() => useFleetSettings.getState().setSharing(FLEET));
    show(membership(ALICE));
    fireEvent.click(screen.getByRole("button", { name: /· Grant access$/ }));
    expect(mockLogin).toHaveBeenCalledWith(ALL_SCOPES.slice(0, 5));
  });

  it("offers a choice when the user's characters are in different fleets", () => {
    signIn([ALICE, BOB]);
    show(membership(ALICE), membership(BOB, 200));
    expect(mockSyncs.at(-1)?.characterId).toBe(ALICE);
    fireEvent.click(screen.getByRole("radio", { name: /Bob/ }));
    expect(mockSyncs.at(-1)?.characterId).toBe(BOB);
  });

  it("offers the waitlist to the pilots who lead the fleet only", () => {
    signIn([ALICE]);
    show(membership(ALICE));
    expect(screen.queryByText(/Waitlist run by/)).not.toBeInTheDocument();
    signIn([BOB]);
    const commander = membership(BOB);
    commander.fleet.role = "fleet_commander";
    show(commander);
    expect(screen.getByText("Waitlist run by Bob")).toBeInTheDocument();
  });
});
