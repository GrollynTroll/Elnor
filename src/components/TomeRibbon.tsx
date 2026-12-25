import { useEffect, useRef } from 'react';

/**
 * Decorative, draggable navigation for the active tome. It lives beside the
 * route transition (not inside it), because that route uses a transform animation
 * which would otherwise become the containing block for position: fixed.
 */
export function TomeRibbon() {
  const ribbonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ribbon = ribbonRef.current;
    if (!ribbon) return;

    const thumb = ribbon.querySelector<HTMLElement>('.tome-ribbon-thumb');
    const flag = ribbon.querySelector<HTMLElement>('.tome-ribbon-flag');
    if (!thumb || !flag) return;

    const root = document.documentElement;
    const scroller = document.scrollingElement ?? root;
    let grabOffset: number | null = null;
    let activePointer: number | null = null;
    let frame: number | null = null;

    const maxScroll = () => Math.max(0, scroller.scrollHeight - window.innerHeight);
    const scrollTop = () => Math.max(0, scroller.scrollTop || window.scrollY);

    const update = () => {
      frame = null;

      const list = document.getElementById('tome-question-list');
      const filters = document.querySelector<HTMLElement>('.filters');
      const rows = list?.querySelectorAll<HTMLElement>('.row[data-q]');
      const max = maxScroll();
      const visible = !!list && !!filters && !!rows?.length && max >= 80;

      ribbon.hidden = !visible;
      root.classList.toggle('has-tome-ribbon', visible);
      if (!visible || !filters || !rows) return;

      ribbon.style.top = `${Math.max(0, filters.getBoundingClientRect().bottom + 8)}px`;
      ribbon.style.bottom = 'calc(12px + var(--safe-bottom))';

      const travel = Math.max(0, ribbon.clientHeight - thumb.offsetHeight);
      const progress = max > 0 ? Math.min(1, scrollTop() / max) : 0;
      thumb.style.transform = `translate3d(0, ${progress * travel}px, 0)`;
      ribbon.setAttribute('aria-valuenow', String(Math.round(progress * 100)));

      // The number on the ribbon must describe the question beside the thumb,
      // not the first partially visible row at the top of the list. Compare the
      // thumb's visual centre with each rendered row and choose the row it overlaps
      // (or the nearest row if the centre falls in a gap).
      const thumbBounds = thumb.getBoundingClientRect();
      const markerY = thumbBounds.top + thumbBounds.height / 2;
      // Rows are in page order, so binary search instead of measuring every one.
      let low = 0;
      let high = rows.length - 1;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (rows[mid].getBoundingClientRect().bottom < markerY) low = mid + 1;
        else high = mid;
      }
      // If the centre falls in a gap, pick whichever neighbour is closer.
      if (low > 0 && markerY - rows[low - 1].getBoundingClientRect().bottom < rows[low].getBoundingClientRect().top - markerY) low--;

      const question = rows[low].dataset.q;
      const label = `No. ${question}`;
      // Only write when it changes. The MutationObserver below watches the whole body,
      // so rewriting the same text would schedule another update on every frame, forever.
      if (flag.textContent !== label) flag.textContent = label;
      ribbon.setAttribute('aria-valuetext', `Question ${question}`);
    };

    const scheduleUpdate = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(update);
    };

    const scrollToPointer = (clientY: number) => {
      if (grabOffset === null) return;
      const bounds = ribbon.getBoundingClientRect();
      const travel = ribbon.clientHeight - thumb.offsetHeight;
      const max = maxScroll();
      if (travel <= 0 || max <= 0) return;

      const progress = Math.min(1, Math.max(0, (clientY - bounds.top - grabOffset) / travel));
      scroller.scrollTop = progress * max;
      scheduleUpdate();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      event.preventDefault();
      activePointer = event.pointerId;

      try {
        ribbon.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is an enhancement; scrolling still works without it.
      }

      const thumbBounds = thumb.getBoundingClientRect();
      grabOffset = thumb.contains(event.target as Node)
        ? event.clientY - thumbBounds.top
        : thumb.offsetHeight / 2;
      ribbon.classList.add('drag');
      scrollToPointer(event.clientY);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== activePointer || grabOffset === null) return;
      event.preventDefault();
      scrollToPointer(event.clientY);
    };

    const stopDragging = (event?: PointerEvent) => {
      if (event && activePointer !== event.pointerId) return;
      grabOffset = null;
      activePointer = null;
      ribbon.classList.remove('drag');
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const current = scrollTop();
      const page = window.innerHeight * 0.8;
      let destination: number | null = null;

      switch (event.key) {
        case 'ArrowUp':
          destination = current - 60;
          break;
        case 'ArrowDown':
          destination = current + 60;
          break;
        case 'PageUp':
          destination = current - page;
          break;
        case 'PageDown':
          destination = current + page;
          break;
        case 'Home':
          destination = 0;
          break;
        case 'End':
          destination = maxScroll();
          break;
        default:
          return;
      }

      event.preventDefault();
      scroller.scrollTop = Math.min(maxScroll(), Math.max(0, destination));
      scheduleUpdate();
    };

    const resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(document.documentElement);
    resizeObserver.observe(document.body);

    const mutationObserver = new MutationObserver(scheduleUpdate);
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    window.visualViewport?.addEventListener('resize', scheduleUpdate);
    ribbon.addEventListener('pointerdown', onPointerDown);
    ribbon.addEventListener('pointermove', onPointerMove);
    ribbon.addEventListener('pointerup', stopDragging);
    ribbon.addEventListener('pointercancel', stopDragging);
    ribbon.addEventListener('lostpointercapture', stopDragging);
    ribbon.addEventListener('keydown', onKeyDown);

    scheduleUpdate();

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
      ribbon.removeEventListener('pointerdown', onPointerDown);
      ribbon.removeEventListener('pointermove', onPointerMove);
      ribbon.removeEventListener('pointerup', stopDragging);
      ribbon.removeEventListener('pointercancel', stopDragging);
      ribbon.removeEventListener('lostpointercapture', stopDragging);
      ribbon.removeEventListener('keydown', onKeyDown);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      root.classList.remove('has-tome-ribbon');
    };
  }, []);

  return (
    <div
      ref={ribbonRef}
      className="tome-ribbon"
      role="scrollbar"
      aria-label="Scroll through this tome"
      aria-orientation="vertical"
      aria-controls="tome-question-list"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={0}
      aria-valuetext="Beginning of tome"
      tabIndex={0}
      hidden
    >
      <div className="tome-ribbon-thumb" aria-hidden="true">
        <span className="tome-ribbon-cloth" />
        <span className="tome-ribbon-gem" />
        <span className="tome-ribbon-flag" />
      </div>
    </div>
  );
}
