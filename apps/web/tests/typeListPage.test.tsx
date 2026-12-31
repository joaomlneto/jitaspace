import "@testing-library/jest-dom/jest-globals";

import type { ComponentType } from "react";
import { beforeAll, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";

import type { TypeListDetail } from "~/app/type-list/[typeListId]/data";

jest.mock("~/components/DataTable", () => ({ DataTable: () => null }));
jest.mock("~/components/EveMail", () => ({
  MailMessageViewer: ({ content }: { content: string }) => (
    <div data-testid="description">{content}</div>
  ),
}));

// Loaded after the mocks: `jest` imported from @jest/globals is not hoisted.
let TypeListPage: ComponentType<{ typeList: TypeListDetail }>;
beforeAll(async () => {
  ({ default: TypeListPage } =
    await import("~/app/type-list/[typeListId]/page.client"));
});

const typeList: TypeListDetail = {
  typeListId: 364,
  name: "Dungeon Ship Restrictions [3048]",
  displayName: null,
  displayDescription: null,
  customDescription: null,
  rules: [],
  members: [],
  groups: {},
  categories: {},
  assemblyLines: [],
};

const renderPage = (overrides: Partial<TypeListDetail>) =>
  render(
    <MantineProvider>
      <TypeListPage typeList={{ ...typeList, ...overrides }} />
    </MantineProvider>,
  );

const texts = () =>
  screen.queryAllByTestId("description").map((el) => el.textContent);

describe("type list page names and descriptions", () => {
  it("shows our description first, labelled, then every CCP name and text", () => {
    renderPage({
      displayName: "Allowed ships",
      displayDescription: "CCP's own text",
      customDescription: "Ships allowed into Smash the Supplier.",
    });
    expect(texts()).toEqual([
      "Ships allowed into Smash the Supplier.",
      "CCP's own text",
    ]);
    expect(screen.getByText("AI-generated")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Allowed ships",
    );
    expect(screen.getByText("Internal name")).toBeInTheDocument();
    expect(
      screen.getByText("Dungeon Ship Restrictions [3048]"),
    ).toBeInTheDocument();
    expect(screen.getByText("Display name")).toBeInTheDocument();
    expect(screen.getByText("CCP's description")).toBeInTheDocument();
  });

  it("shows only the internal name when that is all there is", () => {
    renderPage({});
    expect(screen.getByText("Internal name")).toBeInTheDocument();
    expect(screen.queryByText("Display name")).not.toBeInTheDocument();
    expect(screen.queryByText("CCP's description")).not.toBeInTheDocument();
    expect(screen.queryByText("AI-generated")).not.toBeInTheDocument();
    expect(texts()).toEqual([]);
  });
});
