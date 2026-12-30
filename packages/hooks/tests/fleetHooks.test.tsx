import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";

import type * as AuthModule from "../src/hooks/auth";
import type * as AuthStoreModule from "../src/hooks/auth/useAuthStore";
import type { CharacterSsoSession } from "../src/hooks/auth/useAuthStore";
import type * as FleetModule from "../src/hooks/fleet";

// @swc/jest does not hoist jest.mock above imports, so the modules under test
// are required lazily below.
const mockFetchFleet = jest.fn<(characterId: number) => Promise<unknown>>();
const mockUseFleetQuery =
  jest.fn<
    (
      fleetId: number | undefined,
      headers: Record<string, string>,
      options: { query: { enabled: boolean } },
    ) => unknown
  >();
const mockQuery = (...args: Parameters<typeof mockUseFleetQuery>) =>
  mockUseFleetQuery(...args);
jest.mock("@jitaspace/auth-utils", () => ({
  __esModule: true,
  getEveSsoAccessTokenPayload: jest.fn(),
}));
jest.mock("@jitaspace/esi-client", () => ({
  __esModule: true,
  postCharactersAffiliation: jest.fn(),
  getCharactersCharacterIdRoles: jest.fn(),
  getCharactersCharacterIdFleetQueryOptions: (characterId: number) => ({
    queryKey: [{ url: "fleet", characterId }],
    queryFn: () => mockFetchFleet(characterId),
    retry: false,
  }),
  useGetFleetsFleetId: mockQuery,
  useGetFleetsFleetIdMembers: mockQuery,
  useGetFleetsFleetIdWings: mockQuery,
}));
jest.mock("../src/hooks/auth", () => ({
  __esModule: true,
  ...jest.requireActual<typeof AuthModule>("../src/hooks/auth"),
  useAuthStoreHasHydrated: () => true,
}));

const { useAuthStore } =
  require("../src/hooks/auth/useAuthStore") as typeof AuthStoreModule;
const { useCharacterFleets, useFleet, FLEET_SCOPE } =
  require("../src/hooks/fleet") as typeof FleetModule;

const ALICE = 90000001;
const BOB = 90000002;
const fleet = { fleet_id: 100, fleet_boss_id: ALICE, role: "squad_member" };
const notInFleet = Object.assign(new Error("404"), {
  response: { status: 404 },
});

const session = (characterId: number, scopes = [FLEET_SCOPE]) =>
  ({
    characterId,
    accessToken: `token-${characterId}`,
    accessTokenPayload: { scp: scopes },
    corporationRoles: [],
  }) as unknown as CharacterSsoSession;

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  client = new QueryClient();
  mockFetchFleet.mockReset();
  mockUseFleetQuery.mockReset().mockReturnValue({
    data: { data: "answer" },
    isLoading: false,
    error: null,
  });
  useAuthStore.setState({
    characters: { [ALICE]: session(ALICE), [BOB]: session(BOB) },
  });
});

describe("useCharacterFleets", () => {
  it("lists who is in a fleet, and does not call the others an error", async () => {
    mockFetchFleet.mockImplementation((id) =>
      id === ALICE
        ? Promise.resolve({ data: fleet })
        : Promise.reject(notInFleet),
    );
    const { result } = renderHook(() => useCharacterFleets(), { wrapper });
    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.memberships).toEqual([{ characterId: ALICE, fleet }]);
    expect(result.current.errors).toEqual([]);
    expect(result.current.characterIds).toEqual([ALICE, BOB]);
  });

  it("drops a fleet as soon as ESI says the character has left it", async () => {
    mockFetchFleet.mockResolvedValue({ data: fleet });
    const { result } = renderHook(() => useCharacterFleets(), { wrapper });
    await waitFor(() => expect(result.current.memberships).toHaveLength(2));
    mockFetchFleet.mockRejectedValue(notInFleet);
    await act(() => client.refetchQueries());
    await waitFor(() => expect(result.current.memberships).toEqual([]));
    expect(result.current.errors).toEqual([]);
  });

  it("reports a failure, but keeps a fleet it already knew through one", async () => {
    mockFetchFleet.mockImplementation((id) =>
      id === ALICE
        ? Promise.resolve({ data: fleet })
        : Promise.reject(new Error("502")),
    );
    const { result } = renderHook(() => useCharacterFleets(), { wrapper });
    await waitFor(() => expect(result.current.errors).toHaveLength(1));
    expect(result.current.errors[0]?.characterId).toBe(BOB);
    mockFetchFleet.mockRejectedValue(new Error("502"));
    await act(() => client.refetchQueries());
    expect(result.current.memberships).toEqual([{ characterId: ALICE, fleet }]);
  });

  it("leaves out characters that did not grant the fleet scope", () => {
    useAuthStore.setState({ characters: { [ALICE]: session(ALICE, []) } });
    const { result } = renderHook(() => useCharacterFleets(), { wrapper });
    expect(result.current).toMatchObject({
      characterIds: [],
      isPending: false,
    });
    expect(mockFetchFleet).not.toHaveBeenCalled();
  });
});

describe("useFleet", () => {
  it("reads the fleet with the boss's own token", () => {
    const { result } = renderHook(() => useFleet(100, ALICE), { wrapper });
    expect(result.current).toMatchObject({
      settings: "answer",
      members: "answer",
      wings: "answer",
    });
    expect(mockUseFleetQuery).toHaveBeenCalledTimes(3);
    for (const [fleetId, headers, { query }] of mockUseFleetQuery.mock.calls) {
      expect(fleetId).toBe(100);
      expect(headers).toEqual({ Authorization: `Bearer token-${ALICE}` });
      expect(query.enabled).toBe(true);
    }
  });

  it("asks for nothing, and shows nothing cached, without a boss", () => {
    const { result } = renderHook(() => useFleet(undefined, undefined), {
      wrapper,
    });
    expect(result.current.members).toBeUndefined();
    for (const [, , { query }] of mockUseFleetQuery.mock.calls) {
      expect(query.enabled).toBe(false);
    }
  });
});
