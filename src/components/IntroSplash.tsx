import { useLayoutEffect, useRef, useState } from 'react';
import { WORDMARK, WORDMARK_VIEWBOX } from './brandPaths';
import '../intro.css';

type IntroSplashProps = {
  onComplete: () => void;
};

type NativeBridge = { ElnoraNative?: { introReady?: () => void } };

/** Timeline starts as soon as the first React frame is committed, beneath Android's launch surface. */
const HOLD_UNTIL_MS = 2300;
const FLIGHT_HOME_MS = 620;
const FADE_MS = 260;
const STILL_MS = 700;

export function IntroSplash({ onComplete }: IntroSplashProps) {
  const markRef = useRef<SVGSVGElement>(null);
  const finishRef = useRef<() => void>(() => undefined);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [phase, setPhase] = useState<'waiting' | 'playing' | 'handoff' | 'leaving'>('waiting');
  const [still, setStill] = useState(false);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add('elnora-intro-active');

    const mark = markRef.current;
    const reduceMotion =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches || !!mark?.closest('.calm-mode');
    setStill(reduceMotion);

    const timers: number[] = [];
    let flight: Animation | undefined;
    let completed = false;

    const reveal = () => root.classList.remove('booting');

    const finish = () => {
      if (completed) return;
      completed = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      reveal();
      setPhase('leaving');

      // Keep the real header mark hidden until the overlay has fully faded away.
      timers.push(window.setTimeout(() => {
        root.classList.remove('elnora-intro-active');
        onCompleteRef.current();
      }, FADE_MS));
    };
    finishRef.current = finish;

    const flyHome = () => {
      const target = document.querySelector<HTMLElement>('[data-elnora-brand-mark] img');
      // A nested screen has no home mark to land on, so finish without a false flight.
      if (!mark || !target || typeof mark.animate !== 'function') return finish();

      const from = mark.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      if (from.width <= 0 || to.width <= 0) return finish();

      const x = to.left + to.width / 2 - (from.left + from.width / 2);
      const y = to.top + to.height / 2 - (from.top + from.height / 2);
      const scale = to.width / from.width;

      reveal();
      setPhase('handoff');
      flight = mark.animate(
        [
          { transform: 'translate(-50%, -50%) translate3d(0, 0, 0) scale(1)' },
          { transform: `translate(-50%, -50%) translate3d(${x}px, ${y}px, 0) scale(${scale})` },
        ],
        { duration: FLIGHT_HOME_MS, easing: 'cubic-bezier(.65, 0, .25, 1)', fill: 'forwards' },
      );
      timers.push(window.setTimeout(finish, FLIGHT_HOME_MS));
    };

    // Start the CSS timeline before acknowledging the native splash. The native
    // screen stays above this already-running intro until WebView confirms a paint.
    setPhase('playing');
    timers.push(window.setTimeout(reduceMotion ? finish : flyHome, reduceMotion ? STILL_MS : HOLD_UNTIL_MS));

    // This HTML fallback remains visible if React never mounts. At this point the
    // React intro is already in the DOM and its first layout has been committed.
    document.getElementById('elnora-boot-fallback')?.remove();

    const native = (window as unknown as NativeBridge).ElnoraNative;
    if (native?.introReady) {
      // Two frames ensure the playing state and its first animation frame are
      // submitted before MainActivity asks WebView for its visual-state callback.
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          try {
            native.introReady?.();
          } catch {
            // MainActivity's native timeout still releases the launch surface.
          }
        });
      });
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter') finish();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      root.classList.remove('elnora-intro-active');
      timers.forEach((timer) => window.clearTimeout(timer));
      window.removeEventListener('keydown', onKeyDown);
      flight?.cancel();
      finishRef.current = () => undefined;
    };
  }, []);

  return (
    <div
      className={`intro-overlay is-${phase}${still ? ' is-still' : ''}`}
      role="presentation"
      onClick={() => finishRef.current()}
    >
      <div className="intro-backdrop" aria-hidden="true" />
      <svg ref={markRef} className="intro-flight-mark" viewBox="0 0 256 256" aria-hidden="true">
        <g className="intro-dots">
          {[56, 128, 200].map((y) => (
            <circle key={y} cx="108" cy={y} r="16" />
          ))}
        </g>
        <path className="intro-line intro-arm" pathLength={1} d="M108 56H184" />
        <path className="intro-line intro-arm" pathLength={1} d="M108 128H132" />
        <path className="intro-line intro-arm" pathLength={1} d="M108 200H184" />
        <path className="intro-line intro-curve" pathLength={1} d="M108 56a36 36 0 0 0 0 72" />
        <path className="intro-line intro-curve" pathLength={1} d="M108 128a36 36 0 0 0 0 72" />
        <circle className="intro-answer" cx="180" cy="128" r="18" />
      </svg>
      <div className="intro-copy" aria-hidden="true">
        <svg className="intro-wordmark" viewBox={WORDMARK_VIEWBOX}>
          {WORDMARK.map((glyph, i) => (
            <g key={i} transform={`translate(${glyph.x} 0)`}>
              <path d={glyph.d} style={{ animationDelay: `${1250 + i * 45}ms` }} />
            </g>
          ))}
        </svg>
        <div className="intro-tagline">YOUR TOME OF TESTS</div>
      </div>
      <button className="intro-skip" type="button" aria-label="Skip intro">
        SKIP
      </button>
    </div>
  );
}
