// The route the map measured, as points to draw (section 98, slice 5b).

/** Longitude, latitude. */
export type Point = [number, number];
/** The points of one stretch each: driven, and left. */
export interface RouteLine { driven: Point[]; left: Point[] }
/** At most this many for one stretch: 2,000 for a whole estimate. */
export const MOST_POINTS = 1000;

/** The service's packed line (Google's polyline, five decimals, latitude first). Null when it can't be read, or isn't on earth. */
export function unpackLine(packed: unknown): Point[] | null {
 if (typeof packed !== 'string' || !packed || packed.length > 500_000) return null;
 const points: Point[] = [], at = [0, 0];
 for (let index = 0; index < packed.length;) {
  for (const axis of [0, 1]) {
   let value = 0, shift = 0, code: number;
   do { code = packed.charCodeAt(index++) - 63; if (!(code >= 0 && code < 64) || shift > 30) return null; value += (code & 31) * 2 ** shift; shift += 5; } while (code >= 32);
   at[axis] += value % 2 ? -(value + 1) / 2 : value / 2;
  }
  if (Math.abs(at[0]) > 90e5 || Math.abs(at[1]) > 180e5) return null;
  points.push([at[1] / 1e5, at[0] / 1e5]);
 }
 return points.length > 1 ? points : null;
}

/** The same line with fewer points: every point nearer than `within` degrees to the line without it goes, more of them until it is short enough. */
export function shortLine(points: Point[]): Point[] {
 for (let within = 0.001; ; within *= 2) {
  const kept = keep(points, within);
  if (kept.length <= MOST_POINTS) return kept.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]);
 }
}
/** Ramer, Douglas and Peucker's way, without calling itself: a line can have tens of thousands of points. */
function keep(points: Point[], within: number): Point[] {
 const stays = new Uint8Array(points.length), parts: [number, number][] = [[0, points.length - 1]];
 stays[0] = stays[points.length - 1] = 1;
 for (let part = parts.pop(); part; part = parts.pop()) {
  const [from, to] = part; let most = within, at = -1;
  for (let index = from + 1; index < to; index++) { const off = distance(points[index], points[from], points[to]); if (off > most) { most = off; at = index; } }
  if (at > 0) { stays[at] = 1; parts.push([from, at], [at, to]); }
 }
 return points.filter((_point, index) => stays[index]);
}
function distance([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
 const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy, along = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
 return Math.hypot(x - ax - along * dx, y - ay - along * dy);
}
