import { describe, expect, it } from 'vitest';
import {
  normalizeRotationDegrees,
  signedAngleDelta,
  snapHorizontalRotation,
} from '../src/textRotation';

describe('whiteboard text rotation', () => {
  it('normalizes negative angles and wraps full turns to zero', () => {
    expect(normalizeRotationDegrees(360)).toBe(0);
    expect(normalizeRotationDegrees(720)).toBe(0);
    expect(normalizeRotationDegrees(-90)).toBe(270);
  });

  it('calculates the shortest delta across the 0°/360° boundary', () => {
    expect(signedAngleDelta(359, 1)).toBeCloseTo(2);
    expect(signedAngleDelta(1, 359)).toBeCloseTo(-2);
  });

  it('magnetically snaps just inside the 4° entry threshold', () => {
    expect(snapHorizontalRotation(3.9, false)).toEqual({ degrees: 0, snapped: true });
    expect(snapHorizontalRotation(356.1, false)).toEqual({ degrees: 0, snapped: true });
  });

  it('does not engage outside the entry threshold', () => {
    expect(snapHorizontalRotation(4.1, false)).toEqual({ degrees: 4.1, snapped: false });
    expect(snapHorizontalRotation(355.9, false)).toEqual({ degrees: 355.9, snapped: false });
  });

  it('uses a wider 7° release threshold to prevent snap flicker', () => {
    expect(snapHorizontalRotation(6.5, true)).toEqual({ degrees: 0, snapped: true });
    expect(snapHorizontalRotation(7.1, true)).toEqual({ degrees: 7.1, snapped: false });
  });
});
