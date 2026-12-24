export type Label = { text: string; x: number; y: number; r: number; width: number };
export type PlacedLabel<T extends Label = Label> = T & { left: number; middle: number };

/**
 * Pure: where each country's name goes on the flat map. Names are given
 * busiest first; each tries right, left, above and below its light, and one
 * with no free room is left out rather than printed over another. The list
 * under the map always has them all.
 */
export function placeLabels<T extends Label>(labels: T[], box: { w: number; h: number; line: number }): PlacedLabel<T>[] {
  const { w, h, line } = box;
  // Every light keeps its own spot clear, so a name never hides a neighbour.
  const taken = labels.map((l) => ({ x0: l.x - l.r, x1: l.x + l.r, y0: l.y - l.r, y1: l.y + l.r, of: l }));
  const names: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const out: PlacedLabel<T>[] = [];
  for (const l of labels) {
    const gap = l.r + 4;
    const spots = [
      [l.x + gap, l.y],
      [l.x - gap - l.width, l.y],
      [l.x - l.width / 2, l.y - gap - line / 2],
      [l.x - l.width / 2, l.y + gap + line / 2],
    ];
    for (const [left, middle] of spots) {
      const b = { x0: left - 2, x1: left + l.width + 2, y0: middle - line / 2, y1: middle + line / 2 };
      if (b.x0 < 2 || b.x1 > w - 2 || b.y0 < 2 || b.y1 > h - 2) continue;
      const hits = (o: { x0: number; x1: number; y0: number; y1: number }) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0;
      if (names.some(hits) || taken.some((o) => o.of !== l && hits(o))) continue;
      names.push(b);
      out.push({ ...l, left, middle });
      break;
    }
  }
  return out;
}
