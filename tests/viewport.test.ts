import { describe, expect, it } from 'vitest';
import {
  clampCanvasViewport,
  getVisibleViewportFrame,
  zoomViewportAroundPoint,
  type CanvasMetrics,
} from '../src/viewport';

const metrics: CanvasMetrics = {
  baseX: 40,
  baseY: 24,
  pageWidth: 320,
  pageHeight: 520,
  stageWidth: 400,
  stageHeight: 600,
};

describe('canvas viewport transforms', () => {
  it('keeps the page point under the pinch midpoint anchored while scaling', () => {
    const viewport = { scale: 1.2, x: 18, y: -12 };
    const midpoint = { x: 190, y: 260 };
    const next = zoomViewportAroundPoint(
      viewport,
      2.1,
      midpoint,
      midpoint,
      { x: metrics.baseX, y: metrics.baseY },
    );

    const before = {
      x: (midpoint.x - metrics.baseX - viewport.x) / viewport.scale,
      y: (midpoint.y - metrics.baseY - viewport.y) / viewport.scale,
    };
    const after = {
      x: (midpoint.x - metrics.baseX - next.x) / next.scale,
      y: (midpoint.y - metrics.baseY - next.y) / next.scale,
    };

    expect(after.x).toBeCloseTo(before.x, 8);
    expect(after.y).toBeCloseTo(before.y, 8);
  });

  it('supports a moving pinch midpoint without changing the source page point', () => {
    const viewport = { scale: 1, x: 0, y: 0 };
    const start = { x: 160, y: 210 };
    const current = { x: 205, y: 240 };
    const next = zoomViewportAroundPoint(
      viewport,
      1.7,
      start,
      current,
      { x: metrics.baseX, y: metrics.baseY },
    );

    const before = {
      x: (start.x - metrics.baseX - viewport.x) / viewport.scale,
      y: (start.y - metrics.baseY - viewport.y) / viewport.scale,
    };
    const after = {
      x: (current.x - metrics.baseX - next.x) / next.scale,
      y: (current.y - metrics.baseY - next.y) / next.scale,
    };

    expect(after.x).toBeCloseTo(before.x, 8);
    expect(after.y).toBeCloseTo(before.y, 8);
  });

  it('clamps pan so part of the enlarged page always remains reachable', () => {
    const result = clampCanvasViewport(
      { scale: 3, x: 100000, y: -100000 },
      metrics,
    );

    const left = metrics.baseX + result.x;
    const top = metrics.baseY + result.y;
    const right = left + metrics.pageWidth * result.scale;
    const bottom = top + metrics.pageHeight * result.scale;

    expect(left).toBeLessThanOrEqual(metrics.stageWidth - 56);
    expect(right).toBeGreaterThanOrEqual(56);
    expect(top).toBeLessThanOrEqual(metrics.stageHeight - 56);
    expect(bottom).toBeGreaterThanOrEqual(56);
  });

  it('bounds zoom to the supported range and handles non-finite pan values', () => {
    expect(clampCanvasViewport(
      { scale: 8, x: Number.NaN, y: Number.POSITIVE_INFINITY },
      metrics,
    )).toMatchObject({ scale: 3, x: 0, y: 0 });
  });
});


describe('popup visible viewport frame', () => {
  it('uses the live visual viewport bounds', () => {
    expect(
      getVisibleViewportFrame(
        { offsetLeft: 4, offsetTop: 72, width: 388, height: 416 },
        { width: 412, height: 820 },
      ),
    ).toEqual({ left: 4, top: 72, width: 388, height: 416 });
  });

  it('uses the current layout viewport when visualViewport is unavailable', () => {
    expect(
      getVisibleViewportFrame(null, { width: 412, height: 820 }),
    ).toEqual({ left: 0, top: 0, width: 412, height: 820 });
  });

  it('normalizes invalid metrics without introducing fixed device offsets', () => {
    expect(
      getVisibleViewportFrame(
        { offsetLeft: Number.NaN, offsetTop: Number.NaN, width: Number.NaN, height: Number.NaN },
        { width: 390, height: 780 },
      ),
    ).toEqual({ left: 0, top: 0, width: 390, height: 780 });
  });
});
