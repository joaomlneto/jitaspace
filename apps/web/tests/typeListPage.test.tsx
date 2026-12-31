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

describe("type list page description", () => {
  it("shows our description, labelled as AI-generated, next to CCP's", () => {
    renderPage({
      displayDescription: "CCP's own text",
      customDescription: "Ships allowed into Smash the Supplier.",
    });
    expect(screen.getByText("CCP's own text")).toBeInTheDocument();
    expect(screen.getByTestId("description")).toHaveTextContent(
      "Ships allowed into Smash the Supplier.",
    );
    expect(screen.getByText("AI-generated")).toBeInTheDocument();
  });

  it("shows neither the text nor the label without one", () => {
    renderPage({});
    expect(screen.queryByTestId("description")).not.toBeInTheDocument();
    expect(screen.queryByText("AI-generated")).not.toBeInTheDocument();
  });
});
