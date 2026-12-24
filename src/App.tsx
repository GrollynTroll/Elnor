import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { getFolder, requestPersistence } from './db';
import { goHome, useRoute } from './nav';
import { Toaster } from './toast';
import { FolderList } from './components/FolderList';
import { Sheet } from './components/Sheet';
import { Results } from './components/Results';
import { SettingsScreen } from './components/SettingsScreen';
import { UpdateChecker } from './components/UpdateChecker';
import { IntroSplash } from './components/IntroSplash';
import { TomeRibbon } from './components/TomeRibbon';
import { readAppSettings, saveAppSettings } from './settings';

/**
 * One tome, two screens: the active test while it is open, the results once it has
 * been completed. A completed tome always reopens on its results, so a finished test
 * can never be answered again.
 */
function TomeScreen({ folderId, groupByFives }: { folderId: string; groupByFives: boolean }) {
  const [completed, setCompleted] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    setCompleted(null);
    getFolder(folderId)
      .then((folder) => live && setCompleted(!!folder?.completedAt))
      .catch(() => live && setCompleted(false));
    return () => {
      live = false;
    };
  }, [folderId]);

  if (completed === null) {
    return (
      <main className="page-root">
        <header className="bar">
          <button className="icon-btn" aria-label="Back to library" onClick={goHome}>
            <ArrowLeft size={22} />
          </button>
        </header>
        <div className="skeleton-list delayed" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skeleton-row" />
          ))}
        </div>
      </main>
    );
  }
  return completed ? (
    <Results folderId={folderId} />
  ) : (
    <Sheet folderId={folderId} groupByFives={groupByFives} onCompleted={() => setCompleted(true)} />
  );
}

export default function App() {
  const route = useRoute();
  const [settings, setSettings] = useState(readAppSettings);
  const [showIntro, setShowIntro] = useState(true);
  const previousRoute = useRef(route.name);
  const direction = route.name === 'home' && previousRoute.current !== 'home' ? 'back' : 'forward';
  const changeSettings = (next: typeof settings) => {
    setSettings(next);
    saveAppSettings(next);
  };

  useLayoutEffect(() => {
    previousRoute.current = route.name;
  }, [route.name]);

  useEffect(() => void requestPersistence(), []);

  // Keep the document horizontally contained, but retain a tactile edge response.
  // Only ordinary app-page gestures participate; nested scrollers and full-screen
  // editors keep their own touch handling.
  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;

    let startX = 0;
    let startY = 0;
    let baseOffset = 0;
    let tracking = false;
    let horizontalDrag = false;
    let activeRoute: HTMLElement | null = null;
    let settleHandler: ((event: TransitionEvent) => void) | null = null;

    const removeSettleHandler = () => {
      if (activeRoute && settleHandler) {
        activeRoute.removeEventListener('transitionend', settleHandler);
      }
      settleHandler = null;
    };

    const shouldIgnore = (target: EventTarget | null) => {
      if (!(target instanceof Element) || !root.contains(target)) return true;
      if (target.closest(
        '.screen, .scrim, .menu-scrim, .menu, .toast, .filters, .recent-text-list, ' +
        '[data-horizontal-scroll], input, textarea, select, button, a, [contenteditable="true"]'
      )) return true;

      // Do not steal gestures from any horizontally scrollable child.
      for (let node: Element | null = target; node && node !== root; node = node.parentElement) {
        const overflowX = window.getComputedStyle(node).overflowX;
        if (
          (overflowX === 'auto' || overflowX === 'scroll') &&
          node.scrollWidth > node.clientWidth + 1
        ) return true;
      }
      return false;
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || shouldIgnore(event.target)) {
        tracking = false;
        horizontalDrag = false;
        activeRoute = null;
        return;
      }

      const routeElement = root.querySelector<HTMLElement>('.route-transition');
      if (!routeElement) return;

      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      const currentTranslate = window.getComputedStyle(routeElement).translate;
      baseOffset = Number.parseFloat(currentTranslate) || 0;
      activeRoute = routeElement;
      tracking = true;
      horizontalDrag = false;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking || event.touches.length !== 1 || !activeRoute) return;

      const touch = event.touches[0];
      const deltaX = touch.clientX - startX;
      const deltaY = touch.clientY - startY;

      if (!horizontalDrag) {
        if (Math.abs(deltaX) < 8 && Math.abs(deltaY) < 8) return;
        if (Math.abs(deltaX) <= Math.abs(deltaY) * 1.2) {
          tracking = false;
          activeRoute = null;
          return;
        }

        horizontalDrag = true;
        removeSettleHandler();
        activeRoute.style.transition = 'none';
        activeRoute.style.willChange = 'translate';
      }

      // A resisted displacement gives the edge a rubber-band feel without
      // changing scroll position or creating a horizontally scrollable area.
      event.preventDefault();
      const distance = 48 * (1 - Math.exp(-Math.abs(deltaX) / 120));
      const displacement = Math.sign(deltaX) * distance;
      const offset = Math.max(-52, Math.min(52, baseOffset + displacement));
      activeRoute.style.translate = `${offset.toFixed(2)}px 0px`;
    };

    const release = () => {
      tracking = false;
      if (!horizontalDrag || !activeRoute) {
        horizontalDrag = false;
        activeRoute = null;
        return;
      }

      const routeElement = activeRoute;
      horizontalDrag = false;
      activeRoute = null;

      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        routeElement.style.removeProperty('translate');
        routeElement.style.removeProperty('transition');
        routeElement.style.removeProperty('will-change');
        return;
      }

      const onSettle = (event: TransitionEvent) => {
        if (event.target !== routeElement || event.propertyName !== 'translate') return;
        routeElement.removeEventListener('transitionend', onSettle);
        routeElement.style.removeProperty('translate');
        routeElement.style.removeProperty('transition');
        routeElement.style.removeProperty('will-change');
        if (settleHandler === onSettle) settleHandler = null;
      };

      // Track the settling element so a new drag can safely take over mid-spring.
      activeRoute = routeElement;
      settleHandler = onSettle;
      routeElement.addEventListener('transitionend', onSettle);
      routeElement.style.transition = 'translate 420ms cubic-bezier(0.2, 0.8, 0.2, 1)';
      routeElement.style.translate = '0px 0px';
      activeRoute = null;
    };

    document.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
    document.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    document.addEventListener('touchend', release, { capture: true, passive: true });
    document.addEventListener('touchcancel', release, { capture: true, passive: true });

    return () => {
      document.removeEventListener('touchstart', onTouchStart, true);
      document.removeEventListener('touchmove', onTouchMove, true);
      document.removeEventListener('touchend', release, true);
      document.removeEventListener('touchcancel', release, true);
      removeSettleHandler();
      if (activeRoute) {
        activeRoute.style.removeProperty('translate');
        activeRoute.style.removeProperty('transition');
        activeRoute.style.removeProperty('will-change');
      }
    };
  }, []);

  return (
    <div className={settings.calmMode ? 'calm-mode' : ''}>
      <div
        key={route.name === 'sheet' ? `sheet:${route.id}` : route.name}
        className={`route-transition ${direction === 'forward' ? 'route-forward' : 'route-back'}`}
      >
        {route.name === 'sheet' ? (
          <TomeScreen key={route.id} folderId={route.id} groupByFives={settings.groupByFives} />
        ) : route.name === 'settings' ? (
          <SettingsScreen settings={settings} onChange={changeSettings} onBack={goHome} />
        ) : route.name === 'updates' ? (
          <UpdateChecker onBack={goHome} />
        ) : (
          <FolderList defaultOptionCount={settings.defaultOptionCount} />
        )}
      </div>
      {route.name === 'sheet' && <TomeRibbon />}
      <Toaster />
      {showIntro && <IntroSplash onComplete={() => setShowIntro(false)} />}
    </div>
  );
}
