import { groupCaption } from "./canvasGroupGeometry.js";
import { ViewportPortal, useViewport } from "@xyflow/react";
import type { GroupBounds } from "./graph.js";
export function CanvasGroups({
  groups,
  onToggle,
  onFocus,
  noun = "tables",
  focusedKey,
}: Readonly<{
  groups: GroupBounds[];
  onToggle: (key: string) => void;
  onFocus?: (group: GroupBounds) => void;
  noun?: string;
  focusedKey?: string | null;
}>) {
  const { zoom } = useViewport();
  const headingScale = groupCaption("", zoom).scale;
  const captionHeight = groupCaption("", zoom).height * zoom;
  const captionClearance = groupCaption("", zoom).clearance * zoom;
  const headings: { x: number; y: number; width: number }[] = [];
  const offsets = new Map<string, number>();
  for (const group of groups) {
    const width = groupCaption(group.label, zoom).width * zoom;
    let shift = 0;
    const x = group.x * zoom,
      y = group.y * zoom - captionHeight;
    while (
      headings.some(
        (h) =>
          x < h.x + h.width &&
          x + width > h.x &&
          y - shift < h.y + captionHeight &&
          y - shift + captionHeight > h.y,
      )
    )
      shift += captionClearance;
    headings.push({ x, y: y - shift, width });
    offsets.set(group.key, shift);
  }
  return (
    <ViewportPortal>
      {groups.map((group) => (
        <fieldset
          key={group.key}
          aria-label={`${group.label} ${noun === "tables" ? "table" : noun} group`}
          className={"canvas-group" + (group.hidden ? " is-hidden" : "")}
          style={{
            margin: 0,
            padding: 0,
            minWidth: 0,
            left: group.x,
            top: group.y,
            width: group.width,
            height: group.height,
            borderWidth: Math.max(2, 1.5 / zoom),
          }}
        >
          <header
            className="canvas-group-header nodrag nopan"
            style={{
              top:
                -Math.max(2, 1.5 / zoom) - (offsets.get(group.key) ?? 0) / zoom,
              left: -Math.max(2, 1.5 / zoom),
              transform: `translateY(-100%) scale(${headingScale})`,
              transformOrigin: "bottom left",
            }}
          >
            <strong title={group.label}>{group.label}</strong>
            <span hidden={zoom < 0.3}>
              {group.count} {noun}
              {group.hidden ? " · hidden" : ""}
            </span>
            {onFocus && !group.hidden && (
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm"
                aria-label={`Focus ${group.label} group`}
                title="Focus group paths; Fit all restores the overview"
                aria-pressed={focusedKey === group.key}
                onClick={(event) => {
                  event.stopPropagation();
                  onFocus(group);
                }}
              >
                <i className="bi bi-arrows-fullscreen" aria-hidden="true" />
              </button>
            )}
            <button
              className="btn btn-outline-secondary btn-sm"
              type="button"
              aria-label={`${group.hidden ? "Expand" : "Collapse"} ${group.label} group`}
              title={`${group.hidden ? "Expand" : "Collapse"} group`}
              aria-pressed={!group.hidden}
              onClick={(event) => {
                event.stopPropagation();
                onToggle(group.key);
              }}
            >
              <i
                className={
                  group.hidden ? "bi bi-chevron-right" : "bi bi-chevron-down"
                }
                aria-hidden="true"
              />
            </button>
          </header>
        </fieldset>
      ))}
    </ViewportPortal>
  );
}
