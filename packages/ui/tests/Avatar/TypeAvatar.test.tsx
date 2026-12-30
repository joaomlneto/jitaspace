import "@testing-library/jest-dom/jest-globals";

import { describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render } from "@testing-library/react";

import type * as TypeAvatarModule from "../../Avatar/TypeAvatar";

// eve-icons pulls in the sprite machinery; the placeholder only needs to exist.
jest.mock("@jitaspace/eve-icons", () => ({
  UnknownIcon: () => <span data-testid="unknown-icon" />,
}));

const { TypeAvatar } =
  require("../../Avatar/TypeAvatar") as typeof TypeAvatarModule;

const renderWithMantine = (ui: React.ReactElement) =>
  render(<MantineProvider>{ui}</MantineProvider>);

const srcOf = (container: HTMLElement) =>
  container.querySelector("img")?.getAttribute("src");

describe("TypeAvatar (presentational)", () => {
  it("renders the requested variation", () => {
    const { container } = renderWithMantine(
      <TypeAvatar typeId={587} variation="bp" />,
    );
    expect(srcOf(container)).toContain("/types/587/bp");
  });

  it("loads items from our icon server, which also covers SKINs", () => {
    const { container } = renderWithMantine(
      <TypeAvatar typeId={99266} size={64} />,
    );
    expect(srcOf(container)).toBe(
      "https://icons.jita.space/types/99266/icon?size=64",
    );
    expect(container.querySelector("img")?.getAttribute("srcset")).toContain(
      "https://icons.jita.space/types/99266/icon?size=128 2x",
    );
  });

  it("defaults to the icon variation", () => {
    const { container } = renderWithMantine(<TypeAvatar typeId={587} />);
    expect(srcOf(container)).toContain("/types/587/icon");
  });

  it("never asks the image server which variations a type has", () => {
    // Every type with an image has an `icon`, so there is nothing to look up. A
    // lookup used to cost one more request per blueprint in every list.
    const fetchSpy = jest.fn();
    const previousFetch = global.fetch;
    global.fetch = fetchSpy as unknown as typeof global.fetch;
    try {
      renderWithMantine(<TypeAvatar typeId={587} />);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      global.fetch = previousFetch;
    }
  });

  it("shows the unknown-item glyph when the image fails", () => {
    const { container, getByTestId } = renderWithMantine(
      <TypeAvatar typeId={45000} />,
    );
    fireEvent.error(container.querySelector("img")!);
    expect(getByTestId("unknown-icon")).toBeTruthy();
  });

  it("shows the fallback instead, when one is given", () => {
    // For an item without an image, the contracts browser shows the contract
    // type's icon rather than a question mark.
    const { container, getByTestId, queryByTestId } = renderWithMantine(
      <TypeAvatar
        typeId={45000}
        fallback={<span data-testid="contract-icon" />}
      />,
    );
    fireEvent.error(container.querySelector("img")!);
    expect(getByTestId("contract-icon")).toBeTruthy();
    expect(queryByTestId("unknown-icon")).toBeNull();
  });
});
