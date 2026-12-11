export const GROUP_PADDING = 24;
export const GROUP_HEADER_SPACE = 50;
const CAPTION_HEIGHT = 24;
const CAPTION_CLEARANCE = 2;
export function groupCaption(label: string, zoom: number) {
  const scale = Math.max(1, 10 / (12 * zoom));
  return {
    scale,
    height: CAPTION_HEIGHT * scale,
    clearance: (CAPTION_HEIGHT + CAPTION_CLEARANCE) * scale,
    width:
      (Math.min(180, label.length * 7) + 60 + (zoom >= 0.3 ? 70 : 0)) * scale,
  };
}
export function paddedGroupBounds(
  boxes: readonly { x: number; y: number; width: number; height: number }[],
) {
  const x = Math.min(...boxes.map((box) => box.x)) - GROUP_PADDING;
  const y = Math.min(...boxes.map((box) => box.y)) - GROUP_HEADER_SPACE;
  return {
    x,
    y,
    width:
      Math.max(...boxes.map((box) => box.x + box.width)) - x + GROUP_PADDING,
    height:
      Math.max(...boxes.map((box) => box.y + box.height)) - y + GROUP_PADDING,
  };
}
