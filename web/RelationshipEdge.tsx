import { memo } from "react";
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath } from "@xyflow/react";
import type { EdgeProps } from "@xyflow/react";
import type { Relationship } from "./relationCanvasTypes.js";
export const RelationshipEdge = memo(function RelationshipEdge(
  props: EdgeProps<Relationship>,
) {
  const { sourceX, sourceY, targetX, targetY, data, style, markerEnd } = props;
  const route = data?.route;
  const first = route?.[0],
    last = route?.[route.length - 1];
  const points =
    first && last
      ? [
          { x: sourceX, y: sourceY },
          { x: first.x, y: sourceY },
          ...route,
          { x: last.x, y: targetY },
          { x: targetX, y: targetY },
        ]
      : undefined;
  const path = points
    ? points.map((p, index) => `${index ? "L" : "M"}${p.x},${p.y}`).join(" ")
    : getSmoothStepPath(props)[0];
  const label = data?.label;
  return (
    <>
      <BaseEdge
        id={props.id}
        path={path}
        style={style}
        {...(markerEnd ? { markerEnd } : {})}
      />
      {label?.anchor && (
        <path
          className="relationship-label-connector"
          d={`M${label.anchor.x},${label.anchor.y} L${label.x},${label.y}`}
          fill="none"
          stroke="var(--bs-body-color)"
          strokeWidth={1}
          strokeDasharray="3 3"
          style={{ pointerEvents: "none", opacity: style?.opacity ?? 1 }}
        />
      )}
      {label && data && (
        <EdgeLabelRenderer>
          <div
            className="graph-editor-edge-label relationship-label nodrag nopan"
            data-edge-id={props.id}
            title={data.foreignKey.name}
            style={{
              width: label.width,
              transform: `translate(-50%, -50%) translate(${label.x}px,${label.y}px)`,
              opacity: style?.opacity ?? 1,
            }}
          >
            {data.foreignKey.name}
          </div>
        </EdgeLabelRenderer>
      )}
      <title>{data?.foreignKey.name}</title>
    </>
  );
});
