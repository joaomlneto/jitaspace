import "@testing-library/jest-dom/jest-globals";

import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ESIScope } from "@jitaspace/esi-metadata";

import type * as BannerModuleNamespace from "~/components/ScopeGuard/RequestPermissionsBanner";
import type { ScopeGuardFeature } from "~/components/ScopeGuard/RequestPermissionsBanner";

type BannerModule = typeof BannerModuleNamespace;

// A logged-out visitor, and every search crawler, sees this banner in place of
// a guarded page. It has to say what the page is: before 2026-12 it said
// "Insufficient Scopes" to people who had never logged in.

const mockUseSelectedCharacter = jest.fn<() => unknown>();
jest.mock("@jitaspace/hooks", () => ({
  useSelectedCharacter: () => mockUseSelectedCharacter(),
}));

const mockLoginWithEveOnline = jest.fn();
jest.mock("~/lib/eveOnlineLogin", () => ({
  loginWithEveOnline: (...args: unknown[]) => mockLoginWithEveOnline(...args),
}));

jest.mock("@jitaspace/ui", () => ({
  LoginWithEveOnlineButton: ({ onClick }: { onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      Log in with EVE Online
    </button>
  ),
}));

const mockOpenContextModal = jest.fn();
jest.mock("@mantine/modals", () => ({
  openContextModal: (...args: unknown[]) => mockOpenContextModal(...args),
}));

jest.mock("~/components/ScopeGuard/ScopesTable", () => ({
  ScopesTable: ({ scopes }: { scopes: string[] }) => (
    <ul>
      {scopes.map((scope) => (
        <li key={scope}>{scope}</li>
      ))}
    </ul>
  ),
}));

const SCOPES: ESIScope[] = ["esi-mail.read_mail.v1"];

function renderBanner(feature?: ScopeGuardFeature) {
  // Required lazily: jest.mock is not hoisted above the imports in this setup.
  const { RequestPermissionsBanner } =
    require("~/components/ScopeGuard/RequestPermissionsBanner") as BannerModule;
  return render(
    <MantineProvider>
      <RequestPermissionsBanner requiredScopes={SCOPES} feature={feature} />
    </MantineProvider>,
  );
}

describe("RequestPermissionsBanner", () => {
  beforeEach(() => {
    mockUseSelectedCharacter.mockReset();
    mockLoginWithEveOnline.mockReset();
    mockOpenContextModal.mockReset();
  });

  it("introduces the feature to a logged-out visitor", async () => {
    mockUseSelectedCharacter.mockReturnValue(undefined);
    renderBanner({
      name: "EveMail",
      description: "Access your correspondence whilst out of the game.",
      icon: <span data-testid="feature-icon" />,
    });

    expect(
      screen.getByRole("heading", { level: 1, name: "EveMail" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Access your correspondence whilst out of the game."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("feature-icon")).toBeInTheDocument();
    expect(screen.queryByText("Insufficient Scopes")).not.toBeInTheDocument();
    expect(screen.getByText("Permissions requested")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: "Log in with EVE Online" }),
    );
    expect(mockLoginWithEveOnline).toHaveBeenCalledWith(SCOPES);
  });

  it("opens the login modal with the page's scopes from Customize", async () => {
    mockUseSelectedCharacter.mockReturnValue(undefined);
    renderBanner();

    await userEvent.click(screen.getByRole("button", { name: "Customize" }));
    expect(mockOpenContextModal).toHaveBeenCalledWith(
      expect.objectContaining({
        modal: "login",
        innerProps: { scopes: SCOPES },
      }),
    );
  });

  it("asks a logged-out visitor to log in when the page names no feature", () => {
    mockUseSelectedCharacter.mockReturnValue(undefined);
    renderBanner();

    expect(
      screen.getByRole("heading", { level: 1, name: "Log in to continue" }),
    ).toBeInTheDocument();
  });

  it("keeps the missing-scopes message for a logged-in character", () => {
    mockUseSelectedCharacter.mockReturnValue({
      characterId: 1,
      accessTokenPayload: { scp: [] },
    });
    renderBanner({ name: "EveMail", description: "Mail." });

    expect(screen.getByText("Insufficient Scopes")).toBeInTheDocument();
    expect(screen.getByText("Missing Scopes")).toBeInTheDocument();
    expect(screen.queryByText("EveMail")).not.toBeInTheDocument();
  });
});
