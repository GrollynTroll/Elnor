/** Rotation helpers for whiteboard text objects. Angles are stored in degrees. */

export interface RotationSnapResult {
  degrees: number;
  snapped: boolean;
}

export function normalizeRotationDegrees(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  const normalized = ((degrees % 360) + 360) % 360;
  // Remove binary floating-point residue without quantizing visible gesture motion.
  const stable = Math.round(normalized * 1_000_000) / 1_000_000;
  return stable > 359.999999 ? 0 : stable;
}

/** Smallest signed rotation needed to move from one angle to another. */
export function signedAngleDelta(startDegrees: number, endDegrees: number): number {
  let delta = normalizeRotationDegrees(endDegrees) - normalizeRotationDegrees(startDegrees);
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  return delta;
}

/**
 * Enter the horizontal magnetic zone at 4° and leave it at 7°.
 * The wider exit threshold is hysteresis: it prevents the snap indicator
 * from rapidly toggling when a pointer rests near the edge of the zone.
 */
export function snapHorizontalRotation(
  degrees: number,
  wasSnapped: boolean,
): RotationSnapResult {
  const normalized = normalizeRotationDegrees(degrees);
  const distanceToHorizontal = Math.min(normalized, 360 - normalized);
  const threshold = wasSnapped ? 7 : 4;
  if (distanceToHorizontal <= threshold) return { degrees: 0, snapped: true };
  return { degrees: normalized, snapped: false };
}

export function estimateTextWidth(text: string, size: number): number {
  return Math.max(size * 0.9, Array.from(text || 'Text').length * size * 0.62 + 16);
}

/** Centre of the editor's active-text bounds, expressed in page coordinates. */
export function textRotationOrigin(
  x: number,
  y: number,
  size: number,
  width: number,
): { x: number; y: number } {
  return { x: x + width / 2, y: y - size * 0.405 };
}
