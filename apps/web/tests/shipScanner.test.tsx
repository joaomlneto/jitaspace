import "@testing-library/jest-dom/jest-globals";

import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";

import type * as StoreModule from "../components/Fleet/fleetStore";
import type * as ButtonModule from "../components/Fleet/ScanShipButton";

const mockIds: Record<string, number> = { Gun: 2, Web: 3 };
const mockLookup = jest.fn((names: string[]) =>
  Promise.resolve({
    data: {
      inventory_types: names.flatMap((name) =>
        mockIds[name] ? [{ id: mockIds[name], name }] : [],
      ),
    },
  }),
);
jest.mock("@jitaspace/esi-client", () => ({
  postUniverseIds: (names: string[]) => mockLookup(names),
}));
jest.mock("@jitaspace/eve-components", () => ({
  EveEntitySelect: ({ onChange }: { onChange: (value: string) => void }) => (
    <button onClick={() => onChange("587")}>Pick Rifter</button>
  ),
}));
jest.mock("~/components/Fitting", () => ({
  ShipFittingCard: ({
    items,
  }: {
    items: { typeId: number; flag: string }[];
  }) => (
    <p>fit:{items.map(({ typeId, flag }) => `${typeId}@${flag}`).join(",")}</p>
  ),
}));
const mockNotify = jest.fn();
jest.mock("@mantine/notifications", () => ({
  showNotification: (options: unknown) => mockNotify(options),
}));

const { ScanShipButton } =
  require("../components/Fleet/ScanShipButton") as typeof ButtonModule;
const { useFleetSettings } =
  require("../components/Fleet/fleetStore") as typeof StoreModule;

const FLEET = 100;
const ALICE = 2;
const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
const paste = async (text: string) => {
  fireEvent.paste(screen.getByLabelText("Scan results"), {
    clipboardData: { getData: () => text },
  });
  await settle();
};
const open = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider env="test">
        <ScanShipButton fleetId={FLEET} characterIds={[ALICE]} />
      </MantineProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Scan a ship" }));
  await settle();
};

beforeEach(() => {
  jest.clearAllMocks();
  useFleetSettings.setState({ postedFits: [] });
  globalThis.fetch = jest.fn<typeof fetch>().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve([{ id: 587, name: "Rifter" }]),
  } as Response);
});

describe("scanning a ship for the fleet", () => {
  it("merges the scans pasted and posts the result as a fit", async () => {
    await open();
    await paste("High Power Slots\nGun");
    await paste("High Power Slots\nGun\nGun\nMedium Power Slots\nWeb");
    expect(
      screen.queryByRole("button", { name: "Post to the fleet" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pick Rifter" }));
    fireEvent.click(screen.getByRole("button", { name: "Post to the fleet" }));
    expect(useFleetSettings.getState().postedFits).toEqual([
      {
        fleetId: FLEET,
        characterId: ALICE,
        fit: {
          id: expect.stringMatching(/^scan-/),
          name: "Scanned Rifter",
          shipTypeId: 587,
          items: [
            { typeId: 2, flag: "HiSlot0", quantity: 1 },
            { typeId: 2, flag: "HiSlot1", quantity: 1 },
            { typeId: 3, flag: "MedSlot0", quantity: 1 },
          ],
        },
      },
    ]);
  });

  it("takes a scan out again", async () => {
    await open();
    await paste("High Power Slots\nGun");
    await paste("Medium Power Slots\nWeb");
    expect(screen.getByText("fit:2@HiSlot0,3@MedSlot0")).toBeInTheDocument();
    // A scan's own chip shows what that scan saw.
    fireEvent.click(screen.getByRole("button", { name: "Scan 2" }));
    expect(screen.getByText("fit:3@MedSlot0")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove scan 2" }));
    await settle();
    expect(screen.getByText("fit:2@HiSlot0")).toBeInTheDocument();
  });

  it("says what it could not place, and what is not a scan", async () => {
    await open();
    await paste("High Power Slots\nGun\nMystery");
    expect(screen.getByText(/left out: Mystery/)).toBeInTheDocument();
    await paste("hello");
    expect(mockNotify).toHaveBeenCalledTimes(1);
  });
});
