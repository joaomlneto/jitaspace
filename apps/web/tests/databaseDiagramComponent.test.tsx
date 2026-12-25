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
  onPaneClick: () => void;
  children: ReactNode;
}

jest.mock("@xyflow/react", () => ({
  ReactFlow: (props: FlowProps) => (
    <div>
      <button onClick={props.onPaneClick}>Background</button>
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
  BaseEdge: ({
    id,
    label,
    "data-emphasis": emphasis,
  }: {
    id: string;
    label?: ReactNode;
    "data-emphasis"?: string;
  }) => (
    <div data-testid={id} data-emphasis={emphasis}>
      {label}
    </div>
  ),
  Panel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Controls: () => null,
  Handle: () => null,
  MiniMap: () => null,
  Position: { Top: "top" },
  useKeyPress: () => false,
  useReactFlow: () => ({ fitView: mockFitView }),
}));

const tables = [
  { name: "Type", label: "Type", rowCount: 52000 },
  { name: "Group", label: "Group", rowCount: 1500 },
  { name: "Category", label: "Category", rowCount: 47 },
  { name: "Attribute", label: "Attribute", rowCount: 3 },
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

const emphasis = (table: string) =>
  screen.getByTitle(table).getAttribute("data-emphasis");

describe("DatabaseDiagram", () => {
  beforeEach(() => {
    mockFitView.mockReset();
  });

  it("shows every table with its record count, and nothing highlighted", () => {
    renderDiagram();
    expect(screen.getByTitle("Type")).toHaveTextContent("52,000 records");
    expect(screen.getByTitle("Category")).toHaveTextContent("47 records");
    expect(emphasis("Type")).toBeNull();
    expect(screen.queryByText("groupId")).not.toBeInTheDocument();
  });

  it("highlights a clicked table's relations and names their columns", () => {
    renderDiagram();
    fireEvent.click(screen.getByTitle("Type"));
    expect(emphasis("Type")).toBe("selected");
    expect(emphasis("Group")).toBe("related");
    expect(emphasis("Category")).toBe("dimmed");
    expect(screen.getAllByText("groupId")[0]).toBeInTheDocument();
    expect(screen.queryByText("categoryId")).not.toBeInTheDocument();
    expect(screen.queryByText("3 keys")).not.toBeInTheDocument();
    // The diagram stays where the reader left it.
    expect(mockFitView).not.toHaveBeenCalled();
  });

  it("clears the highlight on a second click or a click on the background", () => {
    renderDiagram();
    fireEvent.click(screen.getByTitle("Type"));
    fireEvent.click(screen.getByTitle("Type"));
    expect(emphasis("Category")).toBeNull();

    fireEvent.click(screen.getByTitle("Type"));
    fireEvent.click(screen.getByText("Background"));
    expect(emphasis("Category")).toBeNull();
  });

  it("moves to a table picked by name, along with its relations", async () => {
    renderDiagram();
    fireEvent.click(screen.getByRole("combobox", { name: "Find a table" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "Category", hidden: true }),
    );
    expect(emphasis("Category")).toBe("selected");
    // Too many to name on one line.
    expect(screen.getByText("3 keys")).toBeInTheDocument();
    expect(mockFitView).toHaveBeenCalledWith(
      expect.objectContaining({
        nodes: [{ id: "Category" }, { id: "Attribute" }, { id: "Group" }],
      }),
    );
  });
});
