import { useEffect, useLayoutEffect, type RefObject } from 'react';

export interface ViewportPoint {
  x: number;
  y: number;
}

export interface CanvasViewport {
  scale: number;
  x: number;
  y: number;
}

export interface CanvasMetrics {
  baseX: number;
  baseY: number;
  pageWidth: number;
  pageHeight: number;
  stageWidth: number;
  stageHeight: number;
}

export const MIN_CANVAS_ZOOM = 0.5;
export const MAX_CANVAS_ZOOM = 3;

/**
 * Changes scale while keeping the canvas point under `anchor` at `target`.
 * All positions are CSS pixels relative to the drawing stage; x/y are pan
 * offsets from the fitted, centered page. Drawing coordinates never change.
 */
export function zoomViewportAroundPoint(
  viewport: CanvasViewport,
  nextScale: number,
  anchor: ViewportPoint,
  target: ViewportPoint,
  origin: ViewportPoint,
): CanvasViewport {
  const scale = Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, nextScale));
  const pageX = (anchor.x - origin.x - viewport.x) / viewport.scale;
  const pageY = (anchor.y - origin.y - viewport.y) / viewport.scale;
  return {
    scale,
    x: target.x - origin.x - pageX * scale,
    y: target.y - origin.y - pageY * scale,
  };
}

/** Keeps a useful strip of the page visible so it can always be recovered. */
export function clampCanvasViewport(
  viewport: CanvasViewport,
  metrics: CanvasMetrics,
  minVisible = 56,
): CanvasViewport {
  const scale = Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, viewport.scale));
  const stageWidth = Math.max(1, metrics.stageWidth);
  const stageHeight = Math.max(1, metrics.stageHeight);
  const visibleX = Math.min(minVisible, stageWidth / 3);
  const visibleY = Math.min(minVisible, stageHeight / 3);
  const scaledWidth = metrics.pageWidth * scale;
  const scaledHeight = metrics.pageHeight * scale;
  const minX = visibleX - metrics.baseX - scaledWidth;
  const maxX = stageWidth - visibleX - metrics.baseX;
  const minY = visibleY - metrics.baseY - scaledHeight;
  const maxY = stageHeight - visibleY - metrics.baseY;

  return {
    scale,
    x: Math.max(minX, Math.min(maxX, Number.isFinite(viewport.x) ? viewport.x : 0)),
    y: Math.max(minY, Math.min(maxY, Number.isFinite(viewport.y) ? viewport.y : 0)),
  };
}
export interface VisibleViewportFrame {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Resolves the visible page rectangle, falling back to the layout viewport when unavailable. */
export function getVisibleViewportFrame(
  viewport: Pick<VisualViewport, 'offsetLeft' | 'offsetTop' | 'width' | 'height'> | null,
  layoutViewport: { width: number; height: number },
): VisibleViewportFrame {
  const metric = (value: number | undefined, fallback: number) =>
    Number.isFinite(value) ? Math.max(0, value as number) : Math.max(0, fallback);

  return {
    left: metric(viewport?.offsetLeft, 0),
    top: metric(viewport?.offsetTop, 0),
    width: metric(viewport?.width, layoutViewport.width),
    height: metric(viewport?.height, layoutViewport.height),
  };
}

/**
 * Pins popup overlays to the currently visible viewport.
 * Android 11+ uses native IME insets when the keyboard is reported open; elsewhere,
 * and as a fallback when native IME insets are unavailable, the visual viewport
 * supplies the live bounds. No keyboard dimensions or device offsets are assumed.
 */
export function usePinToVisualViewport(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const root = document.documentElement;
    const vv = window.visualViewport;
    let frame = 0;

    const clearInlineFrame = () => {
      el.style.removeProperty('top');
      el.style.removeProperty('right');
      el.style.removeProperty('bottom');
      el.style.removeProperty('left');
      el.style.removeProperty('width');
      el.style.removeProperty('height');
    };

    const isSheetScrim = el.classList.contains('scrim') && el.classList.contains('sheet');

    const update = () => {
      if (isSheetScrim && root.dataset.androidImeInsets === 'true') {
        // Android publishes the live inset directly on the document root. Keep the
        // scrim full-size; CSS translates only its sheet above the native keyboard.
        window.cancelAnimationFrame(frame);
        frame = 0;
        clearInlineFrame();
        el.style.removeProperty('--popup-bottom-inset');
        el.style.setProperty('--popup-top-inset', '0px');
        return;
      }

      // Other browsers expose the keyboard through VisualViewport. For sheet dialogs,
      // update inset variables rather than resizing the full-screen scrim every frame.
      if (isSheetScrim) {
        window.cancelAnimationFrame(frame);
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          if (!el.isConnected) return;
          const bounds = getVisibleViewportFrame(vv, {
            width: window.innerWidth,
            height: window.innerHeight,
          });
          const visibleBottom = bounds.top + bounds.height;
          const bottomInset = Math.max(0, window.innerHeight - visibleBottom);
          clearInlineFrame();
          el.style.setProperty('--popup-bottom-inset', `${bottomInset}px`);
          el.style.setProperty('--popup-top-inset', `${bounds.top}px`);
        });
        return;
      }

      // Non-sheet overlays and full-screen editors retain their visible-frame behavior.
      if (root.dataset.androidImeInsets === 'true' && root.dataset.imeOpen === 'true') {
        window.cancelAnimationFrame(frame);
        frame = 0;
        clearInlineFrame();
        return;
      }

      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (!el.isConnected) return;
        const bounds = getVisibleViewportFrame(vv, {
          width: window.innerWidth,
          height: window.innerHeight,
        });
        el.style.top = `${bounds.top}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.left = `${bounds.left}px`;
        el.style.width = `${bounds.width}px`;
        el.style.height = `${bounds.height}px`;
      });
    };

    update();
    window.addEventListener('resize', update, { passive: true });
    window.addEventListener('orientationchange', update);
    vv?.addEventListener('resize', update, { passive: true });
    vv?.addEventListener('scroll', update, { passive: true });
    document.addEventListener('elnora:ime', update);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      document.removeEventListener('elnora:ime', update);
      clearInlineFrame();
    };
  }, [ref]);
}

const EDITABLE = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=range]), textarea, [contenteditable="true"]';

/**
 * Keeps the focused text field visible inside a popup or full-screen form.
 * The overlay itself already ends above the keyboard (native IME inset on Android,
 * visual viewport elsewhere); this scrolls the overlay's own scroller so the field
 * is not left under the keyboard or the popup's header. No keyboard heights are assumed:
 * it simply re-checks whenever focus moves or the keyboard changes size.
 */
export function useKeepFocusedVisible(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let frame = 0;
    let timer = 0;

    const reveal = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const active = document.activeElement;
        if (!(active instanceof HTMLElement) || !root.contains(active) || !active.matches(EDITABLE)) return;

        // Scroll only the popup's own content area, and only when the focused field
        // is actually outside it. Scrolling the page on every viewport frame caused
        // visible jitter while the on-screen keyboard was animating.
        const scroller = active.closest<HTMLElement>('.dialog-body');
        const bounds = scroller?.getBoundingClientRect() ?? root.getBoundingClientRect();
        const field = active.getBoundingClientRect();
        const margin = 12;
        let delta = 0;
        if (field.bottom > bounds.bottom - margin) {
          delta = field.bottom - (bounds.bottom - margin);
        } else if (field.top < bounds.top + margin) {
          delta = field.top - (bounds.top + margin);
        }

        if (Math.abs(delta) > 1) {
          if (scroller && scroller.scrollHeight > scroller.clientHeight) {
            scroller.scrollBy({ top: delta, behavior: 'smooth' });
          } else {
            active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        }
      });
    };

    const scheduleReveal = (delay = 140) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reveal, delay);
    };
    const onFocusIn = () => {
      reveal();
      // Re-check once the keyboard's native entrance animation has settled.
      scheduleReveal(260);
    };
    const onViewportChange = () => scheduleReveal(140);
    const onIme = () => scheduleReveal(220);

    root.addEventListener('focusin', onFocusIn);
    document.addEventListener('elnora:ime', onIme);
    window.addEventListener('resize', onViewportChange);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', onViewportChange);
    vv?.addEventListener('scroll', onViewportChange);
    window.addEventListener('orientationchange', onViewportChange);

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      root.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('elnora:ime', onIme);
      window.removeEventListener('resize', onViewportChange);
      vv?.removeEventListener('resize', onViewportChange);
      vv?.removeEventListener('scroll', onViewportChange);
      window.removeEventListener('orientationchange', onViewportChange);
    };
  }, [ref]);
}
