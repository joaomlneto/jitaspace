import "@testing-library/jest-dom/jest-globals";

import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

import type * as PanelModule from "../components/FleetWaitlist/WaitlistPanel";
import type * as SignUpModule from "../components/FleetWaitlist/WaitlistSignUp";
import type {
  LeaderWaitlist,
  LeaderWaitlistEntry,
  WaitlistEntry,
  WaitlistSummary,
} from "~/lib/fleet/waitlist";

const BOSS = 1;
const ALICE = 2;
const BOB = 3;
const FLEET = 100;
const CODE = "AAAAAAAAAAAA";
const READ_SCOPES = [
  "esi-fleets.read_fleet.v1",
  "esi-location.read_ship_type.v1",
  "esi-skills.read_skills.v1",
  "esi-fittings.read_fittings.v1",
];
const WRITE_FLEET = "esi-fleets.write_fleet.v1";

const NAMES: Record<string, string> = {
  [BOSS]: "Kara",
  [ALICE]: "Alice",
  [BOB]: "Bob",
  587: "Rifter",
  603: "Merlin",
};
const mockName = (id?: number) => NAMES[String(id)] ?? `#${id}`;

interface Session {
  characterId: number;
  accessToken: string;
  accessTokenPayload: { scp: string[] };
}
let mockCharacters: Record<number, Session> = {};
const signIn = (ids: number[], scp = READ_SCOPES) => {
  mockCharacters = Object.fromEntries(
    ids.map((characterId) => [
      characterId,
      {
        characterId,
        accessToken: `token-${characterId}`,
        accessTokenPayload: { scp },
      },
    ]),
  );
};

jest.mock("@jitaspace/hooks", () => ({
  FLEET_SCOPE: "esi-fleets.read_fleet.v1",
  useAccessToken: ({
    characterId,
    scopes = [],
  }: {
    characterId: number;
    scopes?: string[];
  }) => {
    const session = mockCharacters[characterId];
    const isAble =
      session !== undefined &&
      scopes.every((scope) => session.accessTokenPayload.scp.includes(scope));
    return isAble
      ? {
          accessToken: session.accessToken,
          authHeaders: { Authorization: `Bearer ${session.accessToken}` },
        }
      : { accessToken: null, authHeaders: {} };
  },
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ characters: mockCharacters }),
  useAuthStoreHasHydrated: () => true,
  useTypes: () => ({
    data: { 587: { group_id: 25 }, 603: { group_id: 26 } },
  }),
  useCharacterSkills: () => ({ data: { data: { skills: [] } } }),
  useEsiNameLookup: (entries: { id: number }[]) =>
    Object.fromEntries(
      entries.map(({ id }) => [id, { value: { name: mockName(id) } }]),
    ),
  useMultipleCharacterFittings: () => ({
    data: [
      {
        fitting_id: 7,
        name: "Brawl",
        ship_type_id: 587,
        items: [{ type_id: 2, flag: "HiSlot0", quantity: 1 }],
      },
    ],
    isLoading: false,
  }),
}));
const mockEsiInvite = jest.fn<(...args: unknown[]) => Promise<unknown>>();
jest.mock("@jitaspace/esi-client", () => ({
  postFleetsFleetIdMembers: (...args: unknown[]) => mockEsiInvite(...args),
  useGetCharactersCharacterIdShip: () => ({
    data: { data: { ship_type_id: 603, ship_name: "Private name" } },
  }),
}));
jest.mock("@jitaspace/eve-components", () => {
  const named = ({ entityId, typeId }: Record<string, number>) => (
    <span>{mockName(entityId ?? typeId)}</span>
  );
  return {
    EveEntityName: named,
    TypeName: named,
    EveEntityAvatar: () => null,
    TypeAvatar: () => null,
  };
});
jest.mock("~/components/Text", () => ({
  GroupName: ({ groupId }: { groupId: number }) => <span>Class {groupId}</span>,
}));
const mockLogin = jest.fn();
jest.mock("~/lib/eveOnlineLogin", () => ({
  loginWithEveOnline: (...args: unknown[]) => mockLogin(...args),
}));
jest.mock("@jitaspace/ui", () => ({
  LoginWithEveOnlineButton: ({ onClick }: { onClick: () => void }) => (
    <button onClick={onClick}>Log in</button>
  ),
}));
const mockConfirm = jest.fn<(options: { onConfirm: () => void }) => void>();
jest.mock("@mantine/modals", () => ({
  openConfirmModal: (options: { onConfirm: () => void }) =>
    mockConfirm(options),
  openContextModal: jest.fn(),
}));
const mockNotify = jest.fn<(options: { message: string }) => void>();
jest.mock("@mantine/notifications", () => ({
  showNotification: (options: { message: string }) => mockNotify(options),
  hideNotification: jest.fn(),
}));

const mockFetch = jest.fn<typeof fetch>();
interface Call {
  url: string;
  token?: string;
  body?: Record<string, unknown>;
}
/** Everything asked of our own server, apart from the periodic reads. */
let calls: Call[] = [];
let answers: (call: Call) => unknown = () => null;

const { WaitlistPanel } =
  require("../components/FleetWaitlist/WaitlistPanel") as typeof PanelModule;
const { WaitlistSignUp } =
  require("../components/FleetWaitlist/WaitlistSignUp") as typeof SignUpModule;

const settle = () => act(() => jest.advanceTimersByTimeAsync(100));
const poll = () => act(() => jest.advanceTimersByTimeAsync(10_000));
const show = async (ui: ReactNode) => {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MantineProvider env="test">{ui}</MantineProvider>
    </QueryClientProvider>,
  );
  await settle();
};
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await settle();
};

const entry = (overrides: Partial<WaitlistEntry> = {}): WaitlistEntry => ({
  fit: {
    id: "7",
    name: "Brawl",
    shipTypeId: 587,
    items: [{ typeId: 2, flag: "HiSlot0", quantity: 1 }],
  },
  note: "",
  joinedAt: Date.now(),
  revision: "8d2f6a3e-2f3c-4c55-9a53-2f5a0b8f6c11",
  status: "pending",
  ...overrides,
});

// jsdom has no layout, so it leaves this out; Mantine's Select calls it.
Element.prototype.scrollIntoView = jest.fn();

beforeEach(() => {
  jest.useFakeTimers({ now: Date.parse("2026-12-25T12:00:00Z") });
  jest.clearAllMocks();
  calls = [];
  answers = () => null;
  mockEsiInvite.mockResolvedValue({ status: 204 });
  globalThis.fetch = mockFetch.mockImplementation((input, init) => {
    const url = input as string;
    const call: Call = {
      url,
      token: (init?.headers as Record<string, string> | undefined)
        ?.Authorization,
      body: init?.body
        ? (JSON.parse(init.body as string) as Record<string, unknown>)
        : undefined,
    };
    if (call.body && call.body.action !== "read") calls.push(call);
    const answer = url.startsWith("/api/dogma") ? { 3329: 2 } : answers(call);
    const isRefusal =
      typeof answer === "object" && answer !== null && "refuse" in answer;
    return Promise.resolve({
      ok: !isRefusal,
      json: () =>
        Promise.resolve(isRefusal ? { error: answer.refuse } : answer),
    } as Response);
  });
});

describe("the leaders' panel", () => {
  let waitlist: LeaderWaitlist | null;
  const waiting = (
    characterId: number,
    overrides: Partial<LeaderWaitlistEntry> = {},
  ): LeaderWaitlistEntry => ({
    ...entry(),
    characterId,
    seenAt: Date.now(),
    ...overrides,
  });
  const panel = (isBoss = true) => (
    <WaitlistPanel
      fleetId={FLEET}
      leaderId={isBoss ? BOSS : BOB}
      isBoss={isBoss}
    />
  );

  beforeEach(() => {
    signIn([BOSS, BOB], [...READ_SCOPES, WRITE_FLEET]);
    waitlist = {
      code: CODE,
      isOpen: true,
      message: "Shield only",
      entries: [
        waiting(ALICE, {
          note: "First time",
          skills: { canFly: false, missingSkills: 2 },
        }),
      ],
    };
    answers = () => ({ waitlist });
  });

  it("opens a waitlist with a message", async () => {
    waitlist = null;
    await show(panel());
    fireEvent.change(screen.getByLabelText(/Message for the pilots/), {
      target: { value: " Armour fleet " },
    });
    await press("Open a waitlist");
    expect(calls).toEqual([
      {
        url: "/api/fleet/waitlist",
        token: `Bearer token-${BOSS}`,
        body: { action: "open", message: "Armour fleet" },
      },
    ]);
  });

  it("shows who is waiting, in what, and whether they can fly it", async () => {
    await show(panel());
    const row = within(screen.getByRole("row", { name: /Alice/ }));
    expect(row.getByText("Brawl")).toBeInTheDocument();
    expect(row.getByText("Missing 2 skills")).toBeInTheDocument();
    expect(row.getByText("First time")).toBeInTheDocument();
    expect(row.getByText("0 min")).toBeInTheDocument();
  });

  it("approves, and turns down with a reason", async () => {
    await show(panel());
    await press("Approve");
    await press("Turn down");
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText(/Why/), {
      target: { value: "Needs a tank" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Turn down" }));
    await settle();
    const { revision } = entry();
    expect(calls.map(({ body }) => body)).toEqual([
      { action: "review", characterId: ALICE, revision, status: "approved" },
      {
        action: "review",
        characterId: ALICE,
        revision,
        status: "rejected",
        reason: "Needs a tank",
      },
    ]);
  });

  it("invites through ESI from the boss's browser, then says so", async () => {
    waitlist?.entries.splice(
      0,
      1,
      waiting(ALICE, { status: "approved" }),
      waiting(BOB, { status: "approved" }),
    );
    await show(panel());
    await press("Invite all approved (2)");
    expect(mockEsiInvite.mock.calls).toEqual(
      [ALICE, BOB].map((character_id) => [
        FLEET,
        { character_id, role: "squad_member" },
        { Authorization: `Bearer token-${BOSS}` },
      ]),
    );
    expect(calls.map(({ body }) => body?.status)).toEqual([
      "invited",
      "invited",
    ]);
  });

  it("does not claim an invite EVE refused", async () => {
    waitlist?.entries.splice(0, 1, waiting(ALICE, { status: "approved" }));
    mockEsiInvite.mockRejectedValue({
      response: { data: { error: "FleetCandidateOffline" } },
    });
    await show(panel());
    await press("Invite");
    expect(mockNotify).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "EVE answered: FleetCandidateOffline",
      }),
    );
    expect(calls).toEqual([]);
  });

  it("asks the boss for access before it can invite", async () => {
    signIn([BOSS]);
    waitlist?.entries.splice(0, 1, waiting(ALICE, { status: "approved" }));
    await show(panel());
    expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
    await press(/Grant access to send invites/);
    expect(mockLogin).toHaveBeenCalledWith([...READ_SCOPES, WRITE_FLEET]);
  });

  it("lets a commander who is not the boss review but not invite", async () => {
    waitlist?.entries.splice(0, 1, waiting(ALICE, { status: "approved" }));
    await show(panel(false));
    expect(screen.getByText(/only the fleet boss send/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Invite/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Turn down" })).toBeEnabled();
  });

  it("filters by ship class", async () => {
    waitlist?.entries.push(
      waiting(BOB, { fit: { id: "1", name: "", shipTypeId: 603, items: [] } }),
    );
    await show(panel());
    fireEvent.click(screen.getByRole("radio", { name: /Class 26/ }));
    expect(screen.queryByRole("row", { name: /Alice/ })).toBeNull();
    expect(screen.getByRole("row", { name: /Bob/ })).toBeInTheDocument();
  });

  it("closes only after a confirmation", async () => {
    await show(panel());
    await press("Close waitlist");
    expect(calls).toEqual([]);
    act(() => mockConfirm.mock.calls[0]?.[0].onConfirm());
    await settle();
    expect(calls.map(({ body }) => body)).toEqual([{ action: "close" }]);
  });

  it("explains an action the server refused", async () => {
    await show(panel());
    answers = ({ body }) =>
      body?.action === "read" ? { waitlist } : { refuse: "changed" };
    await press("Approve");
    expect(mockNotify.mock.calls[0]?.[0].message).toMatch(
      /changed their ship or left/,
    );
  });
});

describe("the pilots' page", () => {
  let summary: WaitlistSummary | { refuse: string };
  let places: Record<string, WaitlistEntry | null>;

  beforeEach(() => {
    signIn([ALICE]);
    summary = {
      bossId: BOSS,
      isOpen: true,
      message: "Shield only",
      leaderSeenAt: Date.now(),
      waiting: 2,
      longestWaitSince: Date.now() - 12 * 60_000,
      ships: [{ id: 587, count: 2 }],
    };
    places = {};
    answers = ({ token, body }) =>
      body ? { entry: places[token ?? ""] ?? null } : summary;
  });
  const place = (characterId: number, value: WaitlistEntry | null) => {
    places[`Bearer token-${characterId}`] = value;
  };

  it("explains itself without a link, and once closed", async () => {
    await show(<WaitlistSignUp code={null} />);
    expect(screen.getByText("You need a link")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
    summary = { refuse: "not-found" };
    await show(<WaitlistSignUp code={CODE} />);
    expect(screen.getByText("This waitlist is closed")).toBeInTheDocument();
  });

  it("shows the waitlist to a logged-out visitor, and how to join", async () => {
    signIn([]);
    await show(<WaitlistSignUp code={CODE} />);
    expect(screen.getByText("Shield only")).toBeInTheDocument();
    expect(screen.getByText("2 pilots")).toBeInTheDocument();
    expect(screen.getByText("12 min")).toBeInTheDocument();
    await press("Log in");
    expect(mockLogin).toHaveBeenCalledWith(
      expect.arrayContaining(["esi-fittings.read_fittings.v1"]),
    );
  });

  const pick = async (option: RegExp) => {
    fireEvent.click(
      screen.getByRole("combobox", { name: "What will you fly?" }),
    );
    fireEvent.click(screen.getByRole("option", { name: option }));
    await settle();
  };

  it("signs up with a saved fit and the verdict on it, not the skills", async () => {
    await show(<WaitlistSignUp code={CODE} />);
    await pick(/Brawl \(Rifter\)/);
    expect(screen.getByText(/cannot fly this yet/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Note for the fleet commander/), {
      target: { value: "Hello" },
    });
    await press("Join the waitlist");
    expect(calls).toEqual([
      {
        url: `/api/fleet/waitlist/${CODE}`,
        token: `Bearer token-${ALICE}`,
        body: {
          action: "join",
          application: {
            fit: entry().fit,
            note: "Hello",
            skills: { canFly: false, missingSkills: 1 },
          },
        },
      },
    ]);
  });

  it("signs up with the current ship, leaving its name out", async () => {
    await show(<WaitlistSignUp code={CODE} />);
    await pick(/The ship you are in: Merlin/);
    await press("Join the waitlist");
    expect(calls[0]?.body).toMatchObject({
      application: { fit: { name: "", shipTypeId: 603, items: [] } },
    });
    expect(JSON.stringify(calls)).not.toContain("Private name");
  });

  it("tells the pilot when something is decided, and only then", async () => {
    place(ALICE, entry());
    await show(<WaitlistSignUp code={CODE} />);
    await poll();
    expect(mockNotify).not.toHaveBeenCalled();
    place(ALICE, entry({ status: "rejected", reason: "Needs a tank" }));
    await poll();
    place(ALICE, entry({ status: "invited" }));
    await poll();
    place(ALICE, null);
    await poll();
    expect(mockNotify.mock.calls.map(([{ message }]) => message)).toEqual([
      'Alice was turned down for now. "Needs a tank"',
      "Alice is being invited to the fleet. Accept it in EVE.",
      "Alice is no longer on the waitlist.",
    ]);
  });

  it("lets one character leave while another joins", async () => {
    signIn([ALICE, BOB]);
    place(ALICE, entry());
    await show(<WaitlistSignUp code={CODE} />);
    expect(screen.getByRole("combobox", { name: "Pilot" })).toHaveValue("Bob");
    place(ALICE, null);
    await press("Leave the waitlist");
    expect(calls).toMatchObject([
      { token: `Bearer token-${ALICE}`, body: { action: "leave" } },
    ]);
  });

  it("takes no sign-ups while paused", async () => {
    summary = { ...(summary as WaitlistSummary), isOpen: false };
    await show(<WaitlistSignUp code={CODE} />);
    expect(screen.getByText("Sign-ups are paused")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Join the waitlist" }),
    ).toBeNull();
  });
});
