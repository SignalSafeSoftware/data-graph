import { useId, useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import type { ColumnSetting } from "./columnSettings.js";
export function reorderColumns(
  columns: readonly ColumnSetting[],
  source: string,
  target: string,
): ColumnSetting[] {
  const from = columns.findIndex((column) => column.name === source);
  const to = columns.findIndex((column) => column.name === target);
  const result = [...columns];
  if (from < 0 || to < 0 || from === to) return result;
  const [column] = result.splice(from, 1);
  if (column) result.splice(to, 0, column);
  return result;
}
export function useColumnOrder(
  columns: readonly ColumnSetting[] | null,
  onMove: (source: string, target: string) => void,
) {
  const instructions = useId();
  const dragged = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const move = (source: string, target: string) => {
    onMove(source, target);
    const position =
      columns?.findIndex((column) => column.name === target) ?? -1;
    setAnnouncement(
      `${source} moved to position ${position + 1} of ${columns?.length ?? 0}.`,
    );
  };
  const finish = () => {
    dragged.current = null;
    setOver(null);
  };
  const row = (name: string) => ({
    "data-drag-over": over === name || undefined,
    onDragOver: (event: DragEvent<HTMLTableRowElement>) => {
      if (!dragged.current) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setOver(name);
    },
    onDrop: (event: DragEvent<HTMLTableRowElement>) => {
      if (!dragged.current) return;
      event.preventDefault();
      move(dragged.current, name);
      finish();
    },
  });
  const grip = (name: string): ReactNode => (
    <button
      type="button"
      className="data-table-grip column-order-grip"
      draggable
      aria-label={`Move ${name} column`}
      aria-describedby={instructions}
      title="Drag to reorder, or use Arrow Up and Arrow Down"
      onDragStart={(event) => {
        dragged.current = name;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", name);
      }}
      onDragEnd={finish}
      onKeyDown={(event) => {
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
        event.preventDefault();
        const index =
          columns?.findIndex((column) => column.name === name) ?? -1;
        const target = columns?.[index + (event.key === "ArrowUp" ? -1 : 1)];
        if (!target) return;
        const handle = event.currentTarget;
        move(name, target.name);
        requestAnimationFrame(() => handle.focus());
      }}
    >
      <i className="bi bi-grip-vertical" aria-hidden="true" />
    </button>
  );
  const feedback = (
    <>
      <p id={instructions} className="visually-hidden">
        Drag the grip to reorder columns. With the grip focused, use Arrow Up or
        Arrow Down to move a column.
      </p>
      <p role="status" aria-live="polite" className="visually-hidden">
        {announcement}
      </p>
    </>
  );
  const reset = () => {
    finish();
    setAnnouncement("");
  };
  return { row, grip, feedback, reset };
}
