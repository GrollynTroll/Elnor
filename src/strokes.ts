import { getStroke } from 'perfect-freehand';
import type { Stroke } from './model';

/*
 * All stroke geometry comes from perfect-freehand (MIT), the same engine that
 * powers tldraw's pen. We only store raw points and turn them into outlines.
 */

const pathCache = new WeakMap<Stroke, string>();

function outlineToPath(points: number[][]): string {
  if (!points.length) return '';
  const d = points.reduce<(string | number)[]>(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...points[0], 'Q'],
  );
  d.push('Z');
  return d.join(' ');
}

export function strokePath(stroke: Stroke): string {
  let d = pathCache.get(stroke);
  if (d === undefined) {
    d = outlineToPath(
      getStroke(stroke.p, {
        size: stroke.w,
        thinning: 0.5,
        smoothing: 0.5,
        streamline: 0.4,
        simulatePressure: stroke.s,
        last: true,
      }),
    );
    pathCache.set(stroke, d);
  }
  return d;
}

/** Live (still being drawn) strokes change every frame, so they skip the cache. */
export function livePath(stroke: Stroke): string {
  return outlineToPath(
    getStroke(stroke.p, {
      size: stroke.w,
      thinning: 0.5,
      smoothing: 0.5,
      streamline: 0.4,
      simulatePressure: stroke.s,
      last: false,
    }),
  );
}

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boundsOf(strokes: Stroke[], pad = 0): Bounds | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of strokes) {
    const r = s.w / 2;
    for (const [x, y] of s.p) {
      if (x - r < minX) minX = x - r;
      if (y - r < minY) minY = y - r;
      if (x + r > maxX) maxX = x + r;
      if (y + r > maxY) maxY = y + r;
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** True when the eraser circle (centre x,y, radius r) touches the stroke. */
export function strokeHit(stroke: Stroke, x: number, y: number, r: number): boolean {
  const reach = r + stroke.w / 2;
  const pts = stroke.p;
  if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= reach;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    if (distToSegment(x, y, ax, ay, bx, by) <= reach) return true;
  }
  return false;
}
