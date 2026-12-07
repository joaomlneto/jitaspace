import "@testing-library/jest-dom/jest-globals";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { render, screen, waitFor } from "@testing-library/react";

// ---------------------------------------------------------------------------
// EsiClientSSOAccessTokenInjector renders its children and, on mount, (a)
// rehydrates the persisted auth store, (b) schedules a timer that refreshes any
// character whose access token is within ~40s of expiry, and (c) sweeps for
// stale character data (affiliation, corporation roles) on its own interval.
// The server action reports a discriminated outcome: "refreshed" -> store it;
// "requires-reauth" (EVE will not renew the refresh token) -> flag the session
// as expired (keep the character); "error" -> log and keep retrying. We mock the
// auth store and the action so we can drive every branch with fake timers.
// ---------------------------------------------------------------------------

type RefreshOutcome =
  | { status: "refreshed"; accessToken: string; refreshTokenData: string }
  | { status: "requires-reauth" }
  | { status: "error"; message: string };

const mockAddCharacter =
  jest.fn<
    (params: { accessToken: string; refreshToken: string }) => Promise<void>
  >();
const mockMarkSessionExpired = jest.fn<(characterId: number) => void>();
const mockRehydrate = jest.fn<() => Promise<void>>();
const mockRefreshCharacterToken =
  jest.fn<(token: string) => Promise<RefreshOutcome>>();
const mockRefreshStaleCharacterData = jest.fn<() => Promise<void>>();

interface Character {
  characterId: number;
  accessTokenExpirationDate: string;
  refreshToken: string;
  sessionExpired?: boolean;
}

let storeState: {
  addCharacter: typeof mockAddCharacter;
  markCharacterSessionExpired: typeof mockMarkSessionExpired;
  refreshStaleCharacterData: typeof mockRefreshStaleCharacterData;
  characters: Record<string, Character>;
} = {
  addCharacter: mockAddCharacter,
  markCharacterSessionExpired: mockMarkSessionExpired,
  refreshStaleCharacterData: mockRefreshStaleCharacterData,
  characters: {},
};

const useAuthStore = (() => storeState) as unknown as {
  (): typeof storeState;
  getState: () => typeof storeState;
  persist: { rehydrate: () => Promise<void> };
};
useAuthStore.getState = () => storeState;
useAuthStore.persist = { rehydrate: () => mockRehydrate() };

jest.mock("@jitaspace/hooks", () => ({
  useAuthStore,
}));

jest.mock("~/components/EsiClientSSOAccessTokenInjector.actions", () => ({
  refreshCharacterToken: (token: string) => mockRefreshCharacterToken(token),
}));

function nearExpiry(characterId: number, refreshToken: string): Character {
  return {
    characterId,
    accessTokenExpirationDate: new Date(Date.now() - 1000).toISOString(),
    refreshToken,
  };
}

function expiredSession(characterId: number, refreshToken: string): Character {
  // Past-expiry AND flagged as a dead session (EVE will not renew it).
  return { ...nearExpiry(characterId, refreshToken), sessionExpired: true };
}

function renderInjector() {
  const {
    EsiClientSSOAccessTokenInjector,
  } = require("~/components/EsiClientSSOAccessTokenInjector");
  return render(
    <EsiClientSSOAccessTokenInjector>
      <div data-testid="child">hello</div>
    </EsiClientSSOAccessTokenInjector>,
  );
}

describe("EsiClientSSOAccessTokenInjector", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockAddCharacter.mockReset().mockResolvedValue(undefined);
    mockMarkSessionExpired.mockReset();
    mockRehydrate.mockReset().mockResolvedValue(undefined);
    mockRefreshCharacterToken.mockReset().mockResolvedValue({
      status: "refreshed",
      accessToken: "NEW_AT",
      refreshTokenData: "NEW_RT",
    });
    mockRefreshStaleCharacterData.mockReset().mockResolvedValue(undefined);
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: {},
    };
  });

  afterEach(() => {
    // The refresh check re-schedules itself, so there is always a pending
    // timer; drop it (rather than running it) to avoid a stray refresh firing
    // after the assertions.
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("renders its children and rehydrates the persisted store", () => {
    renderInjector();
    expect(screen.getByTestId("child")).toHaveTextContent("hello");
    expect(mockRehydrate).toHaveBeenCalledTimes(1);
  });

  it("sweeps for stale affiliation/roles once rehydrated, then on an interval", async () => {
    // A session restored from localStorage can sit for a long time before its
    // access token nears expiry — long enough for a character to have changed
    // corporation. The sweep has to run off rehydration (not before it, when
    // the store is still empty) and keep running on its own cadence.
    renderInjector();

    await waitFor(() =>
      expect(mockRefreshStaleCharacterData).toHaveBeenCalledTimes(1),
    );

    jest.advanceTimersByTime(5 * 60_000);
    expect(mockRefreshStaleCharacterData).toHaveBeenCalledTimes(2);
  });

  it("refreshes only the near-expiry character, leaving far-future ones alone", async () => {
    // The timer is scheduled ~30s before the *soonest* expiry and, when it
    // fires, the clock (faked) has advanced to that point. So the near-expiry
    // character falls inside the <40s refresh window while the far-future one
    // (expiring an hour later) is filtered out -> exercises both filter sides.
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: {
        soon: nearExpiry(1, "RT_EXPIRING"),
        later: {
          characterId: 2,
          accessTokenExpirationDate: new Date(
            Date.now() + 60 * 60 * 1000,
          ).toISOString(),
          refreshToken: "RT_FUTURE",
        },
      },
    };
    renderInjector();

    // The refresh timer is scheduled with a max(.. , 1000) delay; advance it.
    jest.advanceTimersByTime(2000);

    // Only the expiring character is refreshed; the future one is skipped.
    expect(mockRefreshCharacterToken).toHaveBeenCalledWith("RT_EXPIRING");
    expect(mockRefreshCharacterToken).not.toHaveBeenCalledWith("RT_FUTURE");
    expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(1);

    await waitFor(() =>
      expect(mockAddCharacter).toHaveBeenCalledWith({
        accessToken: "NEW_AT",
        refreshToken: "NEW_RT",
      }),
    );
  });

  it("flags the session as expired (without removing the character) when the refresh token is too old", async () => {
    mockRefreshCharacterToken.mockResolvedValueOnce({
      status: "requires-reauth",
    });
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: { "42": nearExpiry(42, "RT_OLD") },
    };
    renderInjector();

    jest.advanceTimersByTime(2000);

    expect(mockRefreshCharacterToken).toHaveBeenCalledWith("RT_OLD");
    await waitFor(() =>
      expect(mockMarkSessionExpired).toHaveBeenCalledWith(42),
    );
    expect(mockAddCharacter).not.toHaveBeenCalled();
  });

  it("logs and keeps the character on a transient error outcome", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mockRefreshCharacterToken.mockResolvedValueOnce({
      status: "error",
      message: "ESI down",
    });
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: { "7": nearExpiry(7, "RT_TRANSIENT") },
    };
    renderInjector();

    jest.advanceTimersByTime(2000);

    await waitFor(() => expect(consoleError).toHaveBeenCalledWith("ESI down"));
    expect(mockMarkSessionExpired).not.toHaveBeenCalled();
    expect(mockAddCharacter).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("swallows unexpected refresh rejections without crashing", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    mockRefreshCharacterToken.mockRejectedValueOnce(new Error("boom"));
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: { "1": nearExpiry(1, "RT_BAD") },
    };
    renderInjector();

    jest.advanceTimersByTime(2000);

    expect(mockRefreshCharacterToken).toHaveBeenCalledWith("RT_BAD");
    await waitFor(() => expect(consoleError).toHaveBeenCalled());
    expect(mockAddCharacter).not.toHaveBeenCalled();
    expect(mockMarkSessionExpired).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("never refreshes a character whose session is already expired", () => {
    // A dead session is past expiry but must be skipped entirely: refreshing is
    // pointless, and it must not drag the cadence down to a 1s doomed-retry loop.
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: { "5": expiredSession(5, "RT_DEAD") },
    };
    renderInjector();

    // Advance well past the 1s floor the buggy version would have armed.
    jest.advanceTimersByTime(10000);

    expect(mockRefreshCharacterToken).not.toHaveBeenCalled();
    expect(mockAddCharacter).not.toHaveBeenCalled();
  });

  it("refreshes only live sessions, ignoring expired ones in the cadence", async () => {
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: {
        dead: expiredSession(5, "RT_DEAD"),
        live: nearExpiry(6, "RT_LIVE"),
      },
    };
    renderInjector();

    jest.advanceTimersByTime(2000);

    expect(mockRefreshCharacterToken).toHaveBeenCalledWith("RT_LIVE");
    expect(mockRefreshCharacterToken).not.toHaveBeenCalledWith("RT_DEAD");
    expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockAddCharacter).toHaveBeenCalled());
  });

  it("re-arms a bounded retry after a transient error so refreshing resumes", async () => {
    const consoleError = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    // First attempt fails transiently; the default (beforeEach) success is used
    // for the retry.
    mockRefreshCharacterToken.mockResolvedValueOnce({
      status: "error",
      message: "ESI down",
    });
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: { "9": nearExpiry(9, "RT_RETRY") },
    };
    renderInjector();

    // First tick errors out and changes no state...
    jest.advanceTimersByTime(2000);
    await waitFor(() => expect(consoleError).toHaveBeenCalledWith("ESI down"));
    expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(1);
    expect(mockAddCharacter).not.toHaveBeenCalled();

    // ...but a retry is re-armed on a bounded backoff and eventually succeeds,
    // rather than the token staying expired until a page reload.
    jest.advanceTimersByTime(30000);
    expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(mockAddCharacter).toHaveBeenCalledWith({
        accessToken: "NEW_AT",
        refreshToken: "NEW_RT",
      }),
    );
    consoleError.mockRestore();
  });

  it("does not fire a second refresh while one is still in flight for the same character", () => {
    // A refresh whose round-trip outlives the retry backoff must not be
    // double-fired: the duplicate would present the already-rotated refresh
    // token. Model an in-flight refresh with a promise that never settles.
    mockRefreshCharacterToken.mockReturnValueOnce(
      new Promise<RefreshOutcome>(() => undefined),
    );
    storeState = {
      addCharacter: mockAddCharacter,
      markCharacterSessionExpired: mockMarkSessionExpired,
      refreshStaleCharacterData: mockRefreshStaleCharacterData,
      characters: { "3": nearExpiry(3, "RT_SLOW") },
    };
    renderInjector();

    // First tick fires the (never-settling) refresh.
    jest.advanceTimersByTime(2000);
    expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(1);

    // Advancing past two retry backoffs must NOT fire a duplicate while the
    // first refresh is still pending.
    jest.advanceTimersByTime(60000);
    expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(1);
  });

  describe("retrying a refresh that keeps failing", () => {
    const HOUR = 60 * 60_000;
    let consoleError: ReturnType<typeof jest.spyOn>;

    beforeEach(() => {
      consoleError = jest
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
    });

    afterEach(() => {
      consoleError.mockRestore();
    });

    function withCharacter(character: Character) {
      storeState = { ...storeState, characters: { "1": character } };
    }

    it("backs off exponentially and gives up after 8 consecutive failures", async () => {
      mockRefreshCharacterToken.mockResolvedValue({
        status: "error",
        message: "SSO down",
      });
      withCharacter(nearExpiry(1, "RT_FAILING"));
      renderInjector();

      await jest.advanceTimersByTimeAsync(2000);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(1);

      // Retries 30s, 60s, 120s ... after each failure, not every 30s.
      await jest.advanceTimersByTimeAsync(30_000);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(30_000);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(30_000);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(3);

      await jest.advanceTimersByTimeAsync(24 * HOUR);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(8);
    });

    it("stops calling an action the server no longer recognises", async () => {
      // A tab from an older deployment: Next answers 409 and the call throws.
      mockRefreshCharacterToken.mockRejectedValue(
        new Error('Server Action "abc" was not found on the server.'),
      );
      withCharacter(nearExpiry(1, "RT_STALE_TAB"));
      renderInjector();

      await jest.advanceTimersByTimeAsync(24 * HOUR);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(8);
    });

    it("does not retry early when the store changes after a failure", async () => {
      mockRefreshCharacterToken.mockResolvedValue({
        status: "error",
        message: "SSO down",
      });
      withCharacter(nearExpiry(1, "RT_FAILING"));
      const { rerender } = renderInjector();
      await jest.advanceTimersByTimeAsync(2000);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(1);

      // Any store write (e.g. the stale-data sweep) re-runs the effect.
      storeState = { ...storeState, characters: { ...storeState.characters } };
      const {
        EsiClientSSOAccessTokenInjector,
      } = require("~/components/EsiClientSSOAccessTokenInjector");
      rerender(<EsiClientSSOAccessTokenInjector />);
      await jest.advanceTimersByTimeAsync(10_000);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(1);
    });

    it("tries again once the character signs in with a new refresh token", async () => {
      mockRefreshCharacterToken.mockResolvedValue({
        status: "error",
        message: "SSO down",
      });
      withCharacter(nearExpiry(1, "RT_FAILING"));
      const { rerender } = renderInjector();
      await jest.advanceTimersByTimeAsync(24 * HOUR);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(8);

      withCharacter(nearExpiry(1, "RT_NEW_SIGN_IN"));
      const {
        EsiClientSSOAccessTokenInjector,
      } = require("~/components/EsiClientSSOAccessTokenInjector");
      rerender(<EsiClientSSOAccessTokenInjector />);
      await jest.advanceTimersByTimeAsync(2000);
      expect(mockRefreshCharacterToken).toHaveBeenCalledTimes(9);
      expect(mockRefreshCharacterToken).toHaveBeenLastCalledWith(
        "RT_NEW_SIGN_IN",
      );
    });
  });
});
