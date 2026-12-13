import type { Dispatch, SetStateAction } from "react";
import { Dropdown } from "react-bootstrap";
import {
  EditorSubmenu,
  useEditorSubmenus,
} from "@signalsafe/content-editor-react/EditorSubmenu";
import { EditorMenuChoice } from "@signalsafe/content-editor-react/EditorMenuChoice";
import { EditorActionIcon } from "@signalsafe/content-editor-react/EditorActionIcon";
import type { DatabaseGraph } from "../../shared/contracts/graph.js";
import type { Table } from "../../shared/contracts/catalog.js";
import type { Grouping } from "../grouping.js";
import { saveGrouping } from "../grouping.js";
import type { GroupOrientation } from "../canvasTypes.js";
import type { Selection } from "../selection.js";
type Setter<T> = Dispatch<SetStateAction<T>>;
interface Props {
  graph: DatabaseGraph;
  catalog: DatabaseGraph;
  table: Table | undefined;
  canvasMode: "relations" | "access";
  setCanvasMode: Setter<"relations" | "access">;
  setTab: Setter<string>;
  onFocusedDiagrams: () => void;
  onFitAll: () => void;
  layout: () => void;
  neighbors: boolean;
  setNeighbors: Setter<boolean>;
  accessUser: boolean;
  onlyUserAccessPaths: boolean;
  setOnlyUserAccessPaths: Setter<boolean>;
  onlyActiveAccessPaths: boolean;
  setOnlyActiveAccessPaths: Setter<boolean>;
  grouping: Grouping;
  setGrouping: Setter<Grouping>;
  groupingKey: string;
  grid: boolean;
  setGrid: Setter<boolean>;
  minimap: boolean;
  setMinimap: Setter<boolean>;
  showAuxiliary: boolean;
  setShowAuxiliary: Setter<boolean>;
  schema: string;
  setSchema: Setter<string>;
  choose: (selection: Selection) => void;
  groupOrientation: GroupOrientation;
  setGroupOrientation: Setter<GroupOrientation>;
  collapsedGroupCount: number;
  availableGroupCount: number;
  expandAllGroups: () => void;
  collapseAllGroups: () => void;
}
export function ExplorerLayoutMenu({
  graph,
  catalog,
  table,
  canvasMode,
  setCanvasMode,
  setTab,
  onFocusedDiagrams,
  onFitAll,
  layout,
  neighbors,
  setNeighbors,
  accessUser,
  onlyUserAccessPaths,
  setOnlyUserAccessPaths,
  onlyActiveAccessPaths,
  setOnlyActiveAccessPaths,
  grouping,
  setGrouping,
  groupingKey,
  grid,
  setGrid,
  minimap,
  setMinimap,
  showAuxiliary,
  setShowAuxiliary,
  schema,
  setSchema,
  choose,
  groupOrientation,
  setGroupOrientation,
  collapsedGroupCount,
  availableGroupCount,
  expandAllGroups,
  collapseAllGroups,
}: Readonly<Props>) {
  const submenus = useEditorSubmenus();
  return (
    <>
      <Dropdown.Item as="button" onClick={() => onFocusedDiagrams()}>
        Focused diagrams
      </Dropdown.Item>
      <EditorSubmenu
        {...submenus.item("Graph")}
        label="Graph"
        menuLabel="Graph"
        parentOpen={true}
      >
        <Dropdown.Item
          as="button"
          onClick={onFitAll}
          title="Fit all"
          aria-label="Fit all"
        >
          <i className="bi bi-arrows-fullscreen me-2" aria-hidden="true" />
          <span>Fit all</span>
        </Dropdown.Item>
        <Dropdown.Item
          as="button"
          onClick={layout}
          aria-label="Auto layout"
          title="Auto layout"
        >
          <EditorActionIcon action="templates" /> Auto layout
        </Dropdown.Item>
        <Dropdown.Item
          as="button"
          disabled={!table || canvasMode === "access"}
          aria-label="Neighborhood"
          aria-pressed={neighbors}
          title="Filter the canvas and minimap to the selected table and its direct foreign-key neighbors"
          onClick={() => {
            setTab("Canvas");
            setNeighbors((v) => !v);
          }}
        >
          <i className="bi bi-diagram-3 me-2" aria-hidden="true" />
          <span>Neighborhood</span>
        </Dropdown.Item>
      </EditorSubmenu>
      <EditorSubmenu
        {...submenus.item("Canvas")}
        label="Canvas"
        menuLabel="Canvas options"
        parentOpen={true}
      >
        <EditorMenuChoice
          radio
          label="Tables and relationships"
          checked={canvasMode === "relations"}
          onChange={() => {
            setCanvasMode("relations");
            setTab("Canvas");
          }}
        />
        {(graph.provider.capabilities.users ||
          graph.provider.capabilities.roles ||
          graph.provider.capabilities.permissions) && (
          <EditorMenuChoice
            radio
            label="Users, roles and permissions"
            checked={canvasMode === "access"}
            onChange={() => {
              setCanvasMode("access");
              setTab("Canvas");
            }}
          />
        )}
        {canvasMode === "access" && (
          <EditorMenuChoice
            label="Selected user's access paths only"
            checked={onlyUserAccessPaths}
            disabled={!accessUser && !onlyUserAccessPaths}
            onChange={() => setOnlyUserAccessPaths((value) => !value)}
          />
        )}
        {canvasMode === "access" && (
          <EditorMenuChoice
            label="Active access paths only"
            checked={onlyActiveAccessPaths}
            disabled={!accessUser && !onlyActiveAccessPaths}
            onChange={() => setOnlyActiveAccessPaths((value) => !value)}
          />
        )}
        <EditorMenuChoice
          label="Group tables by prefix"
          checked={grouping.enabled}
          onChange={() => {
            const next = { ...grouping, enabled: !grouping.enabled };
            setGrouping(next);
            saveGrouping(groupingKey, next);
          }}
        />
        <EditorMenuChoice
          label="Color tables by prefix"
          checked={grouping.colorTables ?? false}
          onChange={() => {
            const next = {
              ...grouping,
              colorTables: !grouping.colorTables,
            };
            setGrouping(next);
            saveGrouping(groupingKey, next);
          }}
        />
        <EditorMenuChoice
          label="Show grid"
          checked={grid}
          onChange={() => setGrid((value) => !value)}
        />
        <EditorMenuChoice
          label="Show minimap"
          checked={minimap}
          onChange={() => setMinimap((value) => !value)}
        />
        <EditorMenuChoice
          label="Show archive and migration tables"
          checked={showAuxiliary}
          onChange={() => {
            setShowAuxiliary((value) => !value);
            setSchema("");
            choose({ kind: "database" });
          }}
        />
      </EditorSubmenu>
      <EditorSubmenu
        {...submenus.item("Schema")}
        label="Schema"
        menuLabel="Schemas"
        parentOpen={true}
      >
        {["", ...new Set(catalog.tables.map((table) => table.schema))].map(
          (value) => (
            <EditorMenuChoice
              key={value}
              radio
              label={value || "All schemas"}
              checked={schema === value}
              onChange={() => {
                setSchema(value);
                choose({ kind: "database" });
              }}
            />
          ),
        )}
      </EditorSubmenu>
      {grouping.enabled && (
        <>
          <EditorSubmenu
            {...submenus.item("Group orientation")}
            label="Group orientation"
            menuLabel="Group orientation"
            parentOpen={true}
          >
            <EditorMenuChoice
              radio
              label="Compact group grid"
              checked={groupOrientation === "grid"}
              onChange={() => setGroupOrientation("grid")}
            />
            <EditorMenuChoice
              radio
              label="Tables in rows · groups stacked"
              checked={groupOrientation === "rows"}
              onChange={() => setGroupOrientation("rows")}
            />
            <EditorMenuChoice
              radio
              label="Tables in columns · groups side by side"
              checked={groupOrientation === "columns"}
              onChange={() => setGroupOrientation("columns")}
            />
          </EditorSubmenu>
          <EditorSubmenu
            {...submenus.item("Groups")}
            label="Groups"
            menuLabel="Groups"
            parentOpen={true}
          >
            <Dropdown.Item
              as="button"
              disabled={collapsedGroupCount === 0}
              onClick={expandAllGroups}
            >
              Expand all groups
            </Dropdown.Item>
            <Dropdown.Item
              as="button"
              disabled={collapsedGroupCount === availableGroupCount}
              onClick={collapseAllGroups}
            >
              Collapse all groups
            </Dropdown.Item>
          </EditorSubmenu>
        </>
      )}
    </>
  );
}
