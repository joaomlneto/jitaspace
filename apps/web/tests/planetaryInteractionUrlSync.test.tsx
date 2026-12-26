import "@testing-library/jest-dom/jest-globals";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { act, screen } from "@testing-library/react";
import { NuqsAdapter } from "nuqs/adapters/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";

import { CATALOG, COOLANT } from "./planetaryInteractionFixtures";

// The PI pages are prerendered and read their filters through the React nuqs
// adapter, which only sees the URL after hydration: the server snapshot is
// empty. withNuqsTestingAdapter hands the URL over on the first render, so it
// cannot show a component that copies a URL value into state once. These
// tests go through the adapter the pages use, and a real hydration.
jest.mock("@jitaspace/eve-components", () => ({
  TypeAvatar: () => null,
  TypeName: ({ typeId }: { typeId?: number }) => (
    <span>{`type-${typeId}`}</span>
  ),
}));

const { SchematicsBrowser } =
  require("~/components/PlanetaryInteraction/SchematicsBrowser") as typeof import("~/components/PlanetaryInteraction/SchematicsBrowser");

function Browser() {
  return (
    <MantineProvider>
      <NuqsAdapter>
        <SchematicsBrowser catalog={CATALOG} />
      </NuqsAdapter>
    </MantineProvider>
  );
}

let root: ReturnType<typeof hydrateRoot> | undefined;

/** Server-render with no URL, as the build does, then hydrate at `search`. */
async function hydrateAt(search: string) {
  window.history.replaceState(
    null,
    "",
    `/planetary-interaction/schematics${search}`,
  );
  const container = document.createElement("div");
  document.body.appendChild(container);
  container.innerHTML = renderToString(<Browser />);
  await act(async () => {
    root = hydrateRoot(container, <Browser />, {
      // The prerender cannot know the URL, so the first client render differs
      // from it by design; that is not what these tests are about.
      onRecoverableError: () => undefined,
    });
    await Promise.resolve();
  });
}

const searchBox = () =>
  screen.getByRole<HTMLInputElement>("textbox", { name: "Search" });

describe("Schematics browser URL state", () => {
  // jsdom has no scrollIntoView, which a chosen item calls.
  beforeEach(() => {
    Element.prototype.scrollIntoView = jest.fn();
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    document.body.innerHTML = "";
    window.history.replaceState(null, "", "/");
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  });

  it("applies a shared search link on a full page load", async () => {
    await hydrateAt("?q=ionic");

    expect(searchBox().value).toBe("ionic");
    expect(screen.getByText("1 match")).toBeInTheDocument();
  });

  it("applies a shared link to an item on a full page load", async () => {
    await hydrateAt(`?item=${COOLANT}`);

    expect(screen.getByRole("region", { name: "Coolant" })).toBeInTheDocument();
  });

  it("follows the URL when it changes on its own, as back/forward does", async () => {
    await hydrateAt("");
    expect(searchBox().value).toBe("");

    await act(async () => {
      window.history.pushState(null, "", "?q=coolant");
      window.dispatchEvent(new PopStateEvent("popstate"));
      await Promise.resolve();
    });

    expect(searchBox().value).toBe("coolant");
    expect(screen.getByText("1 match")).toBeInTheDocument();
  });
});
