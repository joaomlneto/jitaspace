import "@testing-library/jest-dom/jest-globals";

import type { ComponentType, ReactNode } from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";

import type * as DatabaseDiagramModule from "../components/Status/DatabaseDiagram";

const mockFitView = jest.fn();

// React Flow measures the DOM, which jsdom cannot do. This stand-in renders the
// same nodes and edges through the component's own renderers.
interface FlowProps {
  nodes: { id: string; type: string; data: unknown }[];
  edges: { id: string; type: string; data: unknown }[];
  nodeTypes: Record<string, ComponentType<{ data: unknown }>>;
  edgeTypes: Record<string, ComponentType<{ id: string; data: unknown }>>;
  onNodeClick: (event: unknown, node: { id: string }) => void;
  children: ReactNode;
}

jest.mock("@xyflow/react", () => ({
  ReactFlow: (props: FlowProps) => (
    <div>
      {props.nodes.map((node) => {
        const Table = props.nodeTypes[node.type]!;
        return (
          <button key={node.id} onClick={() => props.onNodeClick(null, node)}>
            <Table data={node.data} />
          </button>
        );
      })}
      {props.edges.map((edge) => {
        const Line = props.edgeTypes[edge.type]!;
        return <Line key={edge.id} id={edge.id} data={edge.data} />;
      })}
      {props.children}
    </div>
  ),
  ReactFlowProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  BaseEdge: ({ id, label }: { id: string; label?: ReactNode }) => (
    <div data-testid={id}>{label}</div>
  ),
  Controls: () => null,
  Handle: () => null,
  MiniMap: () => null,
  Position: { Top: "top" },
  useKeyPress: () => false,
  useReactFlow: () => ({ fitView: mockFitView }),
}));

const columnsOf = (table: string) =>
  table === "Type"
    ? [
        { name: "typeId", type: "integer", primaryKey: true, nullable: false },
        { name: "groupId", type: "integer", primaryKey: false, nullable: true },
      ]
    : [];
const tables = [
  { name: "Type", label: "Type", rowCount: 52000, columns: columnsOf("Type") },
  {
    name: "Group",
    label: "Group",
    rowCount: 1500,
    columns: columnsOf("Group"),
  },
  {
    name: "Category",
    label: "Category",
    rowCount: 47,
    columns: columnsOf("Category"),
  },
  {
    name: "Attribute",
    label: "Attribute",
    rowCount: 3,
    columns: columnsOf("Attribute"),
  },
];
const relations = [
  ...["firstId", "secondId", "thirdId"].map((column) => ({
    table: "Attribute",
    references: "Category",
    columns: [column],
    optional: false,
    unique: false,
  })),
  {
    table: "Type",
    references: "Group",
    columns: ["groupId"],
    optional: false,
    unique: false,
  },
  {
    table: "Group",
    references: "Category",
    columns: ["categoryId"],
    optional: false,
    unique: false,
  },
];

function renderDiagram() {
  const { DatabaseDiagram } =
    require("../components/Status/DatabaseDiagram") as typeof DatabaseDiagramModule;
  render(
    <MantineProvider>
      <DatabaseDiagram tables={tables} relations={relations} />
    </MantineProvider>,
  );
}

const isShown = (table: string) => screen.queryByTitle(table) !== null;

describe("DatabaseDiagram", () => {
  beforeEach(() => {
    mockFitView.mockReset();
  });

  it("shows every table with its record count, and names no keys", () => {
    renderDiagram();
    expect(screen.getByTitle("Type")).toHaveTextContent("52,000 records");
    expect(screen.getByTitle("Category")).toHaveTextContent("47 records");
    expect(screen.queryByText("3 keys")).not.toBeInTheDocument();
    expect(screen.queryByText("Show all tables")).not.toBeInTheDocument();
  });

  it("lists each table's columns, marking its keys", () => {
    renderDiagram();
    expect(screen.getByTitle("typeId: integer, primary key")).toHaveTextContent(
      "typeIdinteger",
    );
    expect(
      screen.getByTitle("groupId: integer, foreign key, can be empty"),
    ).toHaveTextContent("groupIdinteger?");
  });

  it("shows only a clicked table and its relations, naming the keys", () => {
    renderDiagram();
    fireEvent.click(screen.getByTitle("Type"));
    expect(screen.getByTitle("Type")).toHaveAttribute("data-selected", "true");
    expect(screen.getByTitle("Group")).toHaveAttribute(
      "data-selected",
      "false",
    );
    expect(isShown("Category")).toBe(false);
    expect(screen.getByTestId("Type,Group,false,false")).toHaveTextContent(
      "groupId",
    );
    expect(mockFitView).toHaveBeenCalledTimes(1);
  });

  it("goes back to every table on a second click, or with the button", () => {
    renderDiagram();
    fireEvent.click(screen.getByTitle("Type"));
    fireEvent.click(screen.getByTitle("Type"));
    expect(isShown("Category")).toBe(true);

    fireEvent.click(screen.getByTitle("Type"));
    fireEvent.click(screen.getByText("Show all tables"));
    expect(isShown("Category")).toBe(true);
  });

  it("shows a table picked by name", async () => {
    renderDiagram();
    fireEvent.click(screen.getByRole("combobox", { name: "Find a table" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "Category", hidden: true }),
    );
    expect(["Type", "Group", "Category", "Attribute"].filter(isShown)).toEqual([
      "Group",
      "Category",
      "Attribute",
    ]);
    // Too many to name on one line.
    expect(screen.getByText("3 keys")).toBeInTheDocument();
  });
});
