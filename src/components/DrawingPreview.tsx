import { memo, useMemo } from 'react';
import type { DrawingData } from '../model';
import { boundsOf, type Bounds, strokePath } from '../strokes';
import { estimateTextWidth, normalizeRotationDegrees, textRotationOrigin } from '../textRotation';

function unionBounds(a: Bounds | null, b: Bounds): Bounds {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.w, b.x + b.w);
  const bottom = Math.max(a.y + a.h, b.y + b.h);
  return { x, y, w: right - x, h: bottom - y };
}

/** Compact, content-cropped rendering of a saved drawing. */
export const DrawingPreview = memo(function DrawingPreview({ data, height = 60, maxWidth = 150 }: { data: DrawingData; height?: number; maxWidth?: number }) {
  const view = useMemo(() => {
    let bounds = boundsOf(data.strokes, 14);
    for (const item of data.texts ?? []) {
      const fontSize = Math.max(1, item.size);
      const width = estimateTextWidth(item.text, fontSize) + 14;
      const height = fontSize * 1.45 + 10;
      const left = item.x - 7;
      const top = item.y - fontSize * 1.13 - 5;
      const origin = textRotationOrigin(item.x, item.y, fontSize, width - 14);
      const radians = normalizeRotationDegrees(item.rotation ?? 0) * Math.PI / 180;
      const corners = [
        [left, top], [left + width, top],
        [left + width, top + height], [left, top + height],
      ].map(([x, y]) => {
        const dx = x - origin.x;
        const dy = y - origin.y;
        return [
          origin.x + dx * Math.cos(radians) - dy * Math.sin(radians),
          origin.y + dx * Math.sin(radians) + dy * Math.cos(radians),
        ];
      });
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      bounds = unionBounds(bounds, {
        x: Math.min(...xs), y: Math.min(...ys),
        w: Math.max(...xs) - Math.min(...xs),
        h: Math.max(...ys) - Math.min(...ys),
      });
    }
    if (!bounds) return null;
    // Keep very thin or very short drawings from becoming slivers.
    const w = Math.max(bounds.w, 60);
    const h = Math.max(bounds.h, 60);
    return { x: bounds.x - (w - bounds.w) / 2, y: bounds.y - (h - bounds.h) / 2, w, h };
  }, [data]);
  if (!view) return null;
  const width = Math.min(maxWidth, Math.max(40, Math.round((height * view.w) / view.h)));
  return (
    <svg
      className="dthumb-svg"
      width={width}
      height={height}
      viewBox={view.x + ' ' + view.y + ' ' + view.w + ' ' + view.h}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#FFFFFF" />
      {data.strokes.map((s, i) => (
        <path key={'stroke-' + i} d={strokePath(s)} fill={s.c} />
      ))}
      {(data.texts ?? []).map((item) => (
        <text
          key={item.id}
          x={item.x}
          y={item.y}
          fill={item.c}
          fontSize={item.size}
          fontFamily="Nunito, system-ui, Roboto, sans-serif"
          fontWeight="700"
          transform={`rotate(${item.rotation ?? 0} ${textRotationOrigin(item.x, item.y, item.size, estimateTextWidth(item.text, item.size)).x} ${textRotationOrigin(item.x, item.y, item.size, estimateTextWidth(item.text, item.size)).y})`}
        >
          {item.text}
        </text>
      ))}
    </svg>
  );
});
