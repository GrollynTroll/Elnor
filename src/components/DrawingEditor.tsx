import {
  useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Eraser, Hand, Lock, Minus, PencilLine, Plus, Redo2, RotateCcw,
  Trash2, Type, Undo2, Unlock, X, ZoomIn, ZoomOut,
} from 'lucide-react';
import { newId, PAGE_H, PAGE_W, type DrawingData, type DrawingText, type Stroke } from '../model';
import { livePath, strokeHit, strokePath } from '../strokes';
import { useBackToClose } from '../nav';
import {
  clampCanvasViewport, MAX_CANVAS_ZOOM, MIN_CANVAS_ZOOM,
  zoomViewportAroundPoint,
  type CanvasViewport, type ViewportPoint,
} from '../viewport';
import { ConfirmDialog, OverflowMenu } from './Dialog';
import { createTextSessionState, reduceTextSession } from '../textSession';
import {
  estimateTextWidth as textWidth,
  normalizeRotationDegrees,
  signedAngleDelta,
  snapHorizontalRotation,
  textRotationOrigin,
} from '../textRotation';
import { committedTextsToRender, moveTextDraftByPointer, resolveTextDraftAfterGesture } from '../textObjects';

export const INK_COLORS = [
  { name: 'Black', value: '#1C1B18' },
  { name: 'Blue', value: '#2B4FA3' },
  { name: 'Red', value: '#C0392B' },
  { name: 'Green', value: '#1F7A4D' },
  { name: 'Amber', value: '#C47A12' },
] as const;

const SIZES = [
  { name: 'Thin', w: 4 },
  { name: 'Medium', w: 8 },
  { name: 'Thick', w: 16 },
] as const;

const ERASER_RADIUS = 22;
const TEXT_SIZE = 48;
const TEXT_MIN_SIZE = 16;
const TEXT_MAX_SIZE = 144;
const TEXT_SIZE_STEP = 4;
const ZOOM_STEP = 0.1;

type Tool = 'pen' | 'eraser' | 'text' | 'pan';

interface HistoryContent {
  strokes: Stroke[];
  texts: DrawingText[];
}

interface HistoryState extends HistoryContent {
  past: HistoryContent[];
  future: HistoryContent[];
  base: HistoryContent | null;
}

type Action =
  | { t: 'commit'; content: HistoryContent }
  | { t: 'erase-start' }
  | { t: 'erase-set'; strokes: Stroke[] }
  | { t: 'erase-end' }
  | { t: 'erase-cancel' }
  | { t: 'undo' }
  | { t: 'redo' };

function reducer(s: HistoryState, a: Action): HistoryState {
  const current = { strokes: s.strokes, texts: s.texts };
  switch (a.t) {
    case 'commit':
      if (a.content.strokes === s.strokes && a.content.texts === s.texts) return s;
      return {
        ...s,
        strokes: a.content.strokes,
        texts: a.content.texts,
        past: [...s.past, current],
        future: [],
        base: null,
      };
    case 'erase-start':
      return { ...s, base: current };
    case 'erase-set':
      return { ...s, strokes: a.strokes };
    case 'erase-end':
      if (s.base && s.strokes !== s.base.strokes) {
        return { ...s, past: [...s.past, s.base], future: [], base: null };
      }
      return { ...s, base: null };
    case 'erase-cancel':
      return s.base
        ? { ...s, strokes: s.base.strokes, base: null }
        : { ...s, base: null };
    case 'undo': {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return {
        strokes: prev.strokes,
        texts: prev.texts,
        past: s.past.slice(0, -1),
        future: [...s.future, current],
        base: null,
      };
    }
    case 'redo': {
      if (!s.future.length) return s;
      const next = s.future[s.future.length - 1];
      return {
        strokes: next.strokes,
        texts: next.texts,
        past: [...s.past, current],
        future: s.future.slice(0, -1),
        base: null,
      };
    }
  }
}

interface TextDraft extends Omit<DrawingText, 'id'> {
  id: string | null;
}

interface TouchPoint {
  x: number;
  y: number;
}

interface PinchGesture {
  ids: [number, number];
  startDistance: number;
  startCenter: ViewportPoint;
  startViewport: CanvasViewport;
}

interface PanGesture {
  id: number;
  start: ViewportPoint;
  viewport: CanvasViewport;
}

interface TextGesture {
  id: number;
  mode: 'move' | 'resize' | 'rotate';
  start: [number, number];
  draft: TextDraft;
  startPointerAngle?: number;
  lastPointerAngle?: number;
  startRotation?: number;
  currentRotation?: number;
  snapped?: boolean;
}

interface EraseGesture {
  id: number;
  original: Stroke[];
}

interface Props {
  q: number;
  initial: DrawingData | null;
  onSave: (data: DrawingData) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

function distance(a: TouchPoint, b: TouchPoint): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function midpoint(a: TouchPoint, b: TouchPoint): ViewportPoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function commitDraftContent(source: HistoryContent, draft: TextDraft | null): HistoryContent {
  if (!draft) return source;
  const previous = draft.id ? source.texts.find((item) => item.id === draft.id) : undefined;
  if (!draft.text.trim()) {
    if (!previous) return source;
    return { strokes: source.strokes, texts: source.texts.filter((item) => item.id !== previous.id) };
  }
  const nextItem: DrawingText = {
    id: draft.id ?? newId(),
    text: draft.text,
    x: draft.x,
    y: draft.y,
    c: draft.c,
    size: draft.size,
    rotation: normalizeRotationDegrees(draft.rotation ?? 0),
  };
  if (previous) {
    if (
      previous.text === nextItem.text && previous.x === nextItem.x &&
      previous.y === nextItem.y && previous.c === nextItem.c &&
      previous.size === nextItem.size &&
      (previous.rotation ?? 0) === nextItem.rotation
    ) return source;
    return {
      strokes: source.strokes,
      texts: source.texts.map((item) => item.id === nextItem.id ? nextItem : item),
    };
  }
  return { strokes: source.strokes, texts: [...source.texts, nextItem] };
}

export function DrawingEditor({ q, initial, onSave, onDelete, onClose }: Props) {
  const initialStrokes = useRef<Stroke[]>(initial?.strokes ?? []).current;
  const initialTexts = useRef<DrawingText[]>(initial?.texts ?? []).current;
  const [hist, dispatch] = useReducer(reducer, {
    strokes: initialStrokes,
    texts: initialTexts,
    past: [],
    future: [],
    base: null,
  });
  const histRef = useRef(hist);
  histRef.current = hist;

  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState<string>(INK_COLORS[0].value);
  const [sizeIdx, setSizeIdx] = useState(1);
  const [confirm, setConfirm] = useState<null | 'discard' | 'delete'>(null);
  const [busy, setBusy] = useState(false);
  const [, bump] = useState(0);
  const [eraserAt, setEraserAt] = useState<{ x: number; y: number } | null>(null);
  const [zoomLocked, setZoomLocked] = useState(false);
  const [rotationSnapped, setRotationSnapped] = useState(false);
  const [textSession, dispatchTextSession] = useReducer(
    reduceTextSession<TextDraft>,
    createTextSessionState<TextDraft>(),
  );
  const textDraft = textSession.draft;
  const textDraftRef = useRef<TextDraft | null>(textDraft);
  textDraftRef.current = textDraft;
  const [selectedRecentId, setSelectedRecentId] = useState<string | null>(null);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [viewport, setViewportState] = useState<CanvasViewport>({ scale: 1, x: 0, y: 0 });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  const screen = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const textEntry = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLElement>(null);

  const live = useRef<{ id: number; stroke: Stroke } | null>(null);
  const strokesRef = useRef(hist.strokes);
  strokesRef.current = hist.strokes;
  const erasing = useRef<EraseGesture | null>(null);
  const textGesture = useRef<TextGesture | null>(null);
  const panGesture = useRef<PanGesture | null>(null);
  const touchPoints = useRef<Map<number, TouchPoint>>(new Map());
  const pinchGesture = useRef<PinchGesture | null>(null);
  const suppressTouchesUntilUp = useRef(false);
  const penSeen = useRef(false);
  const raf = useRef(0);


  const fitScale = Math.max(
    0.001,
    Math.min(
      Math.max(1, stageSize.w - 16) / PAGE_W,
      Math.max(1, stageSize.h - 16) / PAGE_H,
    ),
  );
  const display = {
    w: Math.max(1, Math.floor(PAGE_W * fitScale)),
    h: Math.max(1, Math.floor(PAGE_H * fitScale)),
  };
  const baseX = (stageSize.w - display.w) / 2;
  const baseY = (stageSize.h - display.h) / 2;
  const canvasMetrics = {
    baseX,
    baseY,
    pageWidth: display.w,
    pageHeight: display.h,
    stageWidth: stageSize.w,
    stageHeight: stageSize.h,
  };

  const applyViewport = (next: CanvasViewport) => {
    const safe = clampCanvasViewport(next, canvasMetrics);
    viewportRef.current = safe;
    setViewportState(safe);
  };

  useLayoutEffect(() => {
    const safe = clampCanvasViewport(viewportRef.current, canvasMetrics);
    if (safe.scale !== viewportRef.current.scale ||
        safe.x !== viewportRef.current.x ||
        safe.y !== viewportRef.current.y) {
      viewportRef.current = safe;
      setViewportState(safe);
    }
  }, [stageSize.w, stageSize.h, display.w, display.h]);

  const changeTextDraft = (next: TextDraft | null) => {
    textDraftRef.current = next;
    dispatchTextSession({ type: 'set-draft', draft: next });
  };

  const commitActiveText = () => {
    const draft = textDraftRef.current;
    if (!draft) return;
    const current = histRef.current;
    const next = commitDraftContent(current, draft);
    if (next !== current) dispatch({ t: 'commit', content: next });
    changeTextDraft(null);
    setTool('pen');
  };

  const dirtyTextDraft = textDraft
    ? (() => {
        const saved = textDraft.id ? hist.texts.find((item) => item.id === textDraft.id) : undefined;
        return saved
          ? saved.text !== textDraft.text || saved.x !== textDraft.x || saved.y !== textDraft.y ||
              saved.size !== textDraft.size || saved.c !== textDraft.c ||
              (saved.rotation ?? 0) !== (textDraft.rotation ?? 0)
          : !!textDraft.text.trim();
      })()
    : false;
  const dirty = hist.strokes !== initialStrokes || hist.texts !== initialTexts || dirtyTextDraft;
  const existing = !!initial && (initial.strokes.length > 0 || (initial.texts?.length ?? 0) > 0);

  const requestClose = useCallback((): false | void => {
    if (dirty && !busy) {
      setConfirm('discard');
      return false;
    }
    onClose();
  }, [dirty, busy, onClose]);
  useBackToClose(requestClose);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setStageSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useEffect(() => {
    const onImeChange = (event: Event) => {
      const detail = (event as CustomEvent<{ visible?: boolean }>).detail;
      dispatchTextSession({ type: 'keyboard-visibility', visible: detail?.visible === true });
    };
    document.addEventListener('elnora:ime', onImeChange);
    return () => document.removeEventListener('elnora:ime', onImeChange);
  }, []);

  useLayoutEffect(() => {
    const updateRestPosition = () => {
      const toolbarElement = toolbar.current;
      const screenElement = screen.current;
      if (!toolbarElement || !screenElement) return;
      const toolbarTop = toolbarElement.getBoundingClientRect().top;
      const restBottom = Math.max(0, window.innerHeight - toolbarTop + 4);
      screenElement.style.setProperty('--text-entry-rest-bottom', restBottom + 'px');
    };

    updateRestPosition();
    const toolbarElement = toolbar.current;
    const observer = toolbarElement ? new ResizeObserver(updateRestPosition) : null;
    if (toolbarElement && observer) observer.observe(toolbarElement);
    window.addEventListener('resize', updateRestPosition);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateRestPosition);
    };
  }, [Boolean(textDraft)]);

  const toPage = (e: { clientX: number; clientY: number }): [number, number] => {
    const element = svg.current;
    const matrix = element?.getScreenCTM();
    if (!element || !matrix) return [0, 0];
    const point = element.createSVGPoint();
    point.x = e.clientX;
    point.y = e.clientY;
    const local = point.matrixTransform(matrix.inverse());
    return [local.x, local.y];
  };

  const toStage = (e: { clientX: number; clientY: number }): TouchPoint => {
    const rect = stage.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const round = (n: number) => Math.round(n * 10) / 10;

  const eraseAt = (x: number, y: number) => {
    setEraserAt({ x, y });
    const current = strokesRef.current;
    const next = current.filter((stroke) => !strokeHit(stroke, x, y, ERASER_RADIUS));
    if (next.length !== current.length) {
      strokesRef.current = next;
      dispatch({ t: 'erase-set', strokes: next });
    }
  };

  const startPinch = () => {
    const points = Array.from(touchPoints.current.entries()).slice(0, 2);
    if (points.length < 2) return;
    const [first, second] = [points[0][1], points[1][1]];
    live.current = null;
    if (erasing.current) {
      strokesRef.current = erasing.current.original;
      dispatch({ t: 'erase-cancel' });
      erasing.current = null;
      setEraserAt(null);
    }
    const interruptedTextGesture = textGesture.current;
    if (interruptedTextGesture) {
      changeTextDraft(resolveTextDraftAfterGesture(
        interruptedTextGesture.draft,
        textDraftRef.current ?? interruptedTextGesture.draft,
        true,
      ));
    }
    textGesture.current = null;
    setRotationSnapped(false);
    panGesture.current = null;
    suppressTouchesUntilUp.current = true;
    pinchGesture.current = zoomLocked ? null : {
      ids: [points[0][0], points[1][0]],
      startDistance: Math.max(1, distance(first, second)),
      startCenter: midpoint(first, second),
      startViewport: { ...viewportRef.current },
    };
    bump((n) => n + 1);
  };

  const updatePinch = () => {
    const gesture = pinchGesture.current;
    if (!gesture || zoomLocked) return;
    const first = touchPoints.current.get(gesture.ids[0]);
    const second = touchPoints.current.get(gesture.ids[1]);
    if (!first || !second) return;
    const currentCenter = midpoint(first, second);
    const currentDistance = Math.max(1, distance(first, second));
    const nextScale = gesture.startViewport.scale * (currentDistance / gesture.startDistance);
    const next = zoomViewportAroundPoint(
      gesture.startViewport,
      nextScale,
      gesture.startCenter,
      currentCenter,
      { x: baseX, y: baseY },
    );
    applyViewport(next);
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as Element | null;

    if (e.pointerType === 'touch') {
      touchPoints.current.set(e.pointerId, toStage(e));
      e.currentTarget.setPointerCapture(e.pointerId);
      if (touchPoints.current.size >= 2) {
        e.preventDefault();
        if (!pinchGesture.current) startPinch();
        return;
      }
      if (suppressTouchesUntilUp.current) return;
    }
    if (textDraftRef.current && !target?.closest('[data-active-text="true"]')) return;
    if (textDraftRef.current && tool === 'text' && target?.closest('[data-active-text="true"]')) {
      const draft = textDraftRef.current;
      const start = toPage(e);
      const rotate = !!target.closest('[data-text-rotate="true"]');
      const resize = !!target.closest('[data-text-resize="true"]');
      const origin = textRotationOrigin(draft.x, draft.y, draft.size, textWidth(draft.text, draft.size));
      const startRotation = draft.rotation ?? 0;
      const startPointerAngle = Math.atan2(start[1] - origin.y, start[0] - origin.x) * 180 / Math.PI;
      const snapped = snapHorizontalRotation(startRotation, false).snapped;
      textGesture.current = {
        id: e.pointerId,
        mode: rotate ? 'rotate' : resize ? 'resize' : 'move',
        start,
        draft: { ...draft, rotation: startRotation },
        ...(rotate ? {
          startPointerAngle,
          lastPointerAngle: startPointerAngle,
          startRotation,
          currentRotation: startRotation,
          snapped,
        } : {}),
      };
      if (rotate) {
        e.preventDefault();
        setRotationSnapped(snapped);
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (tool === 'text') {
      if (!target?.closest('.page')) return;
      const [x, y] = toPage(e);
      changeTextDraft({
        id: null,
        text: '',
        x: round(x),
        y: round(y),
        c: color,
        size: TEXT_SIZE,
        rotation: 0,
      });
      setSelectedRecentId(null);
      return;
    }

    if (tool === 'pan') {
      const point = toStage(e);
      panGesture.current = {
        id: e.pointerId,
        start: point,
        viewport: { ...viewportRef.current },
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    if (!target?.closest('.page')) return;
    if (e.pointerType === 'pen') penSeen.current = true;
    else if (penSeen.current && e.pointerType === 'touch') return;
    if (live.current || erasing.current) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = toPage(e);
    if (tool === 'eraser') {
      erasing.current = { id: e.pointerId, original: strokesRef.current };
      dispatch({ t: 'erase-start' });
      eraseAt(x, y);
    } else {
      const pen = e.pointerType === 'pen';
      live.current = {
        id: e.pointerId,
        stroke: {
          c: color,
          w: SIZES[sizeIdx].w,
          s: !pen,
          p: [[round(x), round(y), pen ? round(e.pressure || 0.5) : 0.5]],
        },
      };
      bump((n) => n + 1);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && touchPoints.current.has(e.pointerId)) {
      touchPoints.current.set(e.pointerId, toStage(e));
    }
    if (pinchGesture.current && e.pointerType === 'touch') {
      e.preventDefault();
      updatePinch();
      return;
    }
    if (suppressTouchesUntilUp.current && e.pointerType === 'touch') return;

    const textMove = textGesture.current;
    if (textMove?.id === e.pointerId) {
      const [x, y] = toPage(e);
      const dx = x - textMove.start[0];
      const dy = y - textMove.start[1];
      if (textMove.mode === 'rotate') {
        const origin = textRotationOrigin(
          textMove.draft.x, textMove.draft.y, textMove.draft.size,
          textWidth(textMove.draft.text, textMove.draft.size),
        );
        const pointerAngle = Math.atan2(y - origin.y, x - origin.x) * 180 / Math.PI;
        const pointerDelta = signedAngleDelta(
          textMove.lastPointerAngle ?? textMove.startPointerAngle ?? pointerAngle,
          pointerAngle,
        );
        textMove.lastPointerAngle = pointerAngle;
        const rawAngle = (textMove.currentRotation ?? textMove.startRotation ?? 0) + pointerDelta;
        const snap = snapHorizontalRotation(rawAngle, textMove.snapped ?? false);
        textMove.currentRotation = snap.degrees;
        textMove.snapped = snap.snapped;
        setRotationSnapped(snap.snapped);
        changeTextDraft({
          ...textMove.draft,
          rotation: normalizeRotationDegrees(round(snap.degrees)),
        });
      } else if (textMove.mode === 'move') {
        changeTextDraft(moveTextDraftByPointer(textMove.draft, textMove.start, [x, y]));
      } else {
        const angle = (textMove.draft.rotation ?? 0) * Math.PI / 180;
        const localDx = dx * Math.cos(angle) + dy * Math.sin(angle);
        const localDy = -dx * Math.sin(angle) + dy * Math.cos(angle);
        const size = Math.max(
          TEXT_MIN_SIZE,
          Math.min(TEXT_MAX_SIZE, textMove.draft.size + (localDx + localDy) * 0.35),
        );
        changeTextDraft({ ...textMove.draft, size: round(size) });
      }
      return;
    }

    const pan = panGesture.current;
    if (pan?.id === e.pointerId) {
      const point = toStage(e);
      applyViewport({
        ...pan.viewport,
        x: pan.viewport.x + point.x - pan.start.x,
        y: pan.viewport.y + point.y - pan.start.y,
      });
      return;
    }

    if (erasing.current?.id === e.pointerId) {
      const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
      for (const event of events.length ? events : [e.nativeEvent]) {
        const [x, y] = toPage(event);
        eraseAt(x, y);
      }
      return;
    }

    const drawing = live.current;
    if (!drawing || drawing.id !== e.pointerId) return;
    const pen = e.pointerType === 'pen';
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const event of events.length ? events : [e.nativeEvent]) {
      const [x, y] = toPage(event);
      drawing.stroke.p.push([round(x), round(y), pen ? round(event.pressure || 0.5) : 0.5]);
    }
    if (!raf.current) {
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        bump((n) => n + 1);
      });
    }
  };

  const finishPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled = false) => {
    if (e.pointerType === 'touch') {
      touchPoints.current.delete(e.pointerId);
      if (pinchGesture.current) {
        if (touchPoints.current.size < 2) pinchGesture.current = null;
        if (touchPoints.current.size === 0) suppressTouchesUntilUp.current = false;
        return;
      }
      if (suppressTouchesUntilUp.current) {
        if (touchPoints.current.size === 0) suppressTouchesUntilUp.current = false;
        return;
      }
    }

    if (textGesture.current?.id === e.pointerId) {
      const gesture = textGesture.current;
      textGesture.current = null;
      if (cancelled) {
        changeTextDraft(resolveTextDraftAfterGesture(
          gesture.draft,
          textDraftRef.current ?? gesture.draft,
          cancelled,
        ));
      }
      if (gesture.mode === 'rotate') setRotationSnapped(false);
      return;
    }
    if (panGesture.current?.id === e.pointerId) {
      panGesture.current = null;
      return;
    }
    if (erasing.current?.id === e.pointerId) {
      erasing.current = null;
      setEraserAt(null);
      dispatch({ t: cancelled ? 'erase-cancel' : 'erase-end' });
      if (cancelled) strokesRef.current = histRef.current.strokes;
      return;
    }

    const drawing = live.current;
    if (!drawing || drawing.id !== e.pointerId) return;
    live.current = null;
    if (!cancelled) {
      dispatch({
        t: 'commit',
        content: {
          strokes: [...strokesRef.current, drawing.stroke],
          texts: histRef.current.texts,
        },
      });
    }
    bump((n) => n + 1);
  };

  const zoomBy = (delta: number) => {
    if (zoomLocked) return;
    const current = viewportRef.current;
    const nextScale = Math.max(
      MIN_CANVAS_ZOOM,
      Math.min(MAX_CANVAS_ZOOM, Number((current.scale + delta).toFixed(2))),
    );
    const center = { x: stageSize.w / 2, y: stageSize.h / 2 };
    applyViewport(zoomViewportAroundPoint(
      current,
      nextScale,
      center,
      center,
      { x: baseX, y: baseY },
    ));
  };

  const resetView = () => {
    if (zoomLocked) return;
    const reset = clampCanvasViewport({ scale: 1, x: 0, y: 0 }, canvasMetrics);
    viewportRef.current = reset;
    setViewportState(reset);
  };

  const editRecentText = (id: string) => {
    const item = histRef.current.texts.find((entry) => entry.id === id);
    if (!item) return;
    commitActiveText();
    changeTextDraft({ ...item, rotation: item.rotation ?? 0 });
    setTool('text');
    setSelectedRecentId(null);
  };

  const deleteRecentText = (id: string) => {
    const current = histRef.current;
    const committed = commitDraftContent(current, textDraftRef.current);
    const texts = committed.texts.filter((item) => item.id !== id);
    if (committed !== current || texts.length !== current.texts.length) {
      dispatch({ t: 'commit', content: { strokes: current.strokes, texts } });
    }
    changeTextDraft(null);
    setTool('pen');
    setSelectedRecentId(null);
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    const current = histRef.current;
    const content = commitDraftContent(current, textDraftRef.current);
    if (content !== current) dispatch({ t: 'commit', content });
    changeTextDraft(null);
    try {
      if (content.strokes.length === 0 && content.texts.length === 0) await onDelete();
      else await onSave({ v: 1, w: PAGE_W, h: PAGE_H, strokes: content.strokes, texts: content.texts });
      onClose();
    } catch {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await onDelete();
      onClose();
    } catch {
      setBusy(false);
      setConfirm(null);
    }
  };

  return createPortal(
    <div
      ref={screen}
      className="screen draw-screen"
      data-ime-visible={textSession.keyboardVisible ? "true" : "false"}
      role="dialog"
      aria-modal="true"
      aria-label={'Drawing for question ' + q}
    >
      <header className="bar">
        <button className="icon-btn" aria-label="Close drawing" onClick={() => void requestClose()}>
          <X size={22} />
        </button>
        <div className="bar-title">
          <span className="bar-main">Question {q}</span>
          <span className="bar-sub">Drawing</span>
        </div>
        {existing && <OverflowMenu label="Drawing options" items={[{ label: 'Delete drawing', danger: true, onSelect: () => setConfirm('delete') }]} />}
        <button className="btn filled" disabled={!dirty || busy} onClick={save}>
          Save
        </button>
      </header>

      <div className="zoom-controls" role="group" aria-label="Canvas zoom controls">
        <div className="zoom-group">
          <button
            className="icon-btn zoom-step"
            aria-label="Zoom out"
            disabled={zoomLocked || viewport.scale <= MIN_CANVAS_ZOOM}
            onClick={() => { commitActiveText(); zoomBy(-ZOOM_STEP); }}
          >
            <ZoomOut size={19} />
          </button>
          <span className="zoom-value" aria-live="polite">{Math.round(viewport.scale * 100)}%</span>
          <button
            className="icon-btn zoom-step"
            aria-label="Zoom in"
            disabled={zoomLocked || viewport.scale >= MAX_CANVAS_ZOOM}
            onClick={() => { commitActiveText(); zoomBy(ZOOM_STEP); }}
          >
            <ZoomIn size={19} />
          </button>
          <button
            className="icon-btn zoom-step"
            aria-label="Recenter canvas"
            title="Reset zoom and position"
            disabled={zoomLocked || (viewport.scale === 1 && viewport.x === 0 && viewport.y === 0)}
            onClick={() => { commitActiveText(); resetView(); }}
          >
            <RotateCcw size={17} />
          </button>
        </div>
        <button
          className={'btn text zoom-lock' + (zoomLocked ? ' on' : '')}
          aria-pressed={zoomLocked}
          onClick={() => {
            commitActiveText();
            setZoomLocked((value) => {
              if (!value) pinchGesture.current = null;
              return !value;
            });
          }}
        >
          {zoomLocked ? <Lock size={16} /> : <Unlock size={16} />}
          <span>{zoomLocked ? 'Zoom locked' : 'Lock zoom'}</span>
        </button>
      </div>

      <div
        className="draw-stage"
        ref={stage}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finishPointer(e)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="page-positioner"
          style={{
            left: baseX,
            top: baseY,
            transform: 'translate3d(' + viewport.x + 'px,' + viewport.y + 'px,0)',
          }}
        >
          <svg
            ref={svg}
            className="page"
            width={display.w}
            height={display.h}
            viewBox={'0 0 ' + PAGE_W + ' ' + PAGE_H}
            data-testid="drawing-canvas"
            style={{
              cursor: tool === 'eraser' ? 'cell' : tool === 'text' ? 'text' : tool === 'pan' ? 'grab' : 'crosshair',
              transform: 'scale(' + viewport.scale + ')',
            }}
          >
            <defs>
              <pattern id="dots" width="50" height="50" patternUnits="userSpaceOnUse">
                <circle cx="25" cy="25" r="1.7" fill="#1C1B18" opacity="0.16" />
              </pattern>
            </defs>
            <rect width={PAGE_W} height={PAGE_H} fill="#FBFAF6" />
            <rect width={PAGE_W} height={PAGE_H} fill="url(#dots)" />
            {hist.strokes.map((stroke, index) => (
              <path key={'stroke-' + index} d={strokePath(stroke)} fill={stroke.c} />
            ))}
            {live.current && <path d={livePath(live.current.stroke)} fill={live.current.stroke.c} />}
            {committedTextsToRender(hist.texts, textDraft?.id ?? null).map((item) => (
              <text
                key={item.id}
                x={item.x}
                y={item.y}
                fill={item.c}
                fontSize={item.size}
                fontFamily="Nunito, system-ui, Roboto, sans-serif"
                fontWeight="700"
                pointerEvents="none"
                transform={`rotate(${item.rotation ?? 0} ${textRotationOrigin(item.x, item.y, item.size, textWidth(item.text, item.size)).x} ${textRotationOrigin(item.x, item.y, item.size, textWidth(item.text, item.size)).y})`}
              >
                {item.text}
              </text>
            ))}
            {textDraft && (() => {
              const width = textWidth(textDraft.text, textDraft.size);
              const height = textDraft.size * 1.45;
              const left = textDraft.x - 7;
              const top = textDraft.y - textDraft.size * 1.13 - 5;
              const bottom = top + height;
              const right = left + width + 14;
              const origin = textRotationOrigin(textDraft.x, textDraft.y, textDraft.size, width);
              const rotateY = top - 31;
              return (
                <g
                  data-active-text="true"
                  transform={`rotate(${textDraft.rotation ?? 0} ${origin.x} ${origin.y})`}
                >
                  <rect
                    x={left}
                    y={top}
                    width={width + 14}
                    height={height + 10}
                    rx={8}
                    fill="rgba(255,255,255,0.12)"
                    stroke="var(--accent)"
                    strokeWidth={3}
                    strokeDasharray="9 6"
                    pointerEvents="all"
                  />
                  <text
                    x={textDraft.x}
                    y={textDraft.y}
                    fill={textDraft.c}
                    fontSize={textDraft.size}
                    fontFamily="Nunito, system-ui, Roboto, sans-serif"
                    fontWeight="700"
                    opacity={textDraft.text ? 1 : 0.45}
                    pointerEvents="none"
                  >
                    {textDraft.text || 'Text'}
                  </text>
                  <line
                    x1={origin.x}
                    y1={top}
                    x2={origin.x}
                    y2={rotateY + 13}
                    stroke="var(--accent)"
                    strokeWidth={2.5}
                    pointerEvents="none"
                  />
                  <circle
                    data-text-rotate="true"
                    aria-label="Rotate text"
                    cx={origin.x}
                    cy={rotateY}
                    r={13}
                    fill={rotationSnapped ? 'var(--accent)' : 'var(--surface)'}
                    stroke="var(--accent)"
                    strokeWidth={4}
                    pointerEvents="all"
                  />
                  <circle
                    data-text-resize="true"
                    cx={right}
                    cy={bottom}
                    r={15}
                    fill="var(--accent)"
                    stroke="var(--surface)"
                    strokeWidth={4}
                    pointerEvents="all"
                  />
                </g>
              );
            })()}
            {eraserAt && (
              <circle
                cx={eraserAt.x}
                cy={eraserAt.y}
                r={ERASER_RADIUS}
                fill="#C0392B"
                fillOpacity="0.1"
                stroke="#C0392B"
                strokeOpacity="0.6"
                strokeWidth="2"
                pointerEvents="none"
              />
            )}
          </svg>
        </div>
      </div>

      <footer className="toolbar" ref={toolbar}>
        {textDraft && (
          <div className="text-entry" ref={textEntry}>
            <input
              className="input"
              data-input-focused={textSession.inputFocused ? 'true' : 'false'}
              onFocus={() => dispatchTextSession({ type: 'input-focus', focused: true })}
              onBlur={() => dispatchTextSession({ type: 'input-focus', focused: false })}
              type="text"
              value={textDraft.text}
              placeholder="Type text for the canvas"
              aria-label="Text on canvas"
              onChange={(e) => changeTextDraft(textDraftRef.current
                ? { ...textDraftRef.current, text: e.target.value }
                : null)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
            />
            <div className="text-size-controls" role="group" aria-label="Text size">
              <button
                className="icon-btn text-size-step"
                aria-label="Decrease text size"
                disabled={textDraft.size <= TEXT_MIN_SIZE}
                onClick={() => changeTextDraft(textDraftRef.current
                  ? { ...textDraftRef.current, size: Math.max(TEXT_MIN_SIZE, textDraftRef.current.size - TEXT_SIZE_STEP) }
                  : null)}
              >
                <Minus size={16} />
              </button>
              <span>{Math.round(textDraft.size)}</span>
              <button
                className="icon-btn text-size-step"
                aria-label="Increase text size"
                disabled={textDraft.size >= TEXT_MAX_SIZE}
                onClick={() => changeTextDraft(textDraftRef.current
                  ? { ...textDraftRef.current, size: Math.min(TEXT_MAX_SIZE, textDraftRef.current.size + TEXT_SIZE_STEP) }
                  : null)}
              >
                <Plus size={16} />
              </button>
            </div>
            <button className="btn filled" onClick={commitActiveText}>Done</button>
          </div>
        )}

        <div className="recent-texts" aria-label="Recent text objects">
          <span className="recent-text-heading">Text</span>
          <div className="recent-text-list">
            {hist.texts.length === 0 ? (
              <span className="recent-empty">Placed text will appear here</span>
            ) : hist.texts.map((item) => (
              <div key={item.id} className={'recent-chip' + (selectedRecentId === item.id ? ' active' : '')}>
                <button
                  className="recent-chip-title"
                  title={item.text}
                  aria-label={'Select text: ' + item.text}
                  aria-pressed={selectedRecentId === item.id}
                  onClick={() => setSelectedRecentId((current) => current === item.id ? null : item.id)}
                >
                  {item.text}
                </button>
                {selectedRecentId === item.id && (
                  <span className="recent-chip-actions">
                    <button onClick={() => editRecentText(item.id)}>Edit</button>
                    <button className="danger" onClick={() => deleteRecentText(item.id)}>Delete</button>
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="tool-row">
          <div className="seg" role="group" aria-label="Tool">
            <button
              className={tool === 'pen' ? 'on' : ''}
              aria-pressed={tool === 'pen'}
              onClick={() => { commitActiveText(); setTool('pen'); }}
              aria-label="Pen"
            >
              <PencilLine size={18} />
              <span>Pen</span>
            </button>
            <button
              className={tool === 'eraser' ? 'on' : ''}
              aria-pressed={tool === 'eraser'}
              onClick={() => { commitActiveText(); setTool('eraser'); }}
              aria-label="Eraser"
            >
              <Eraser size={18} />
              <span>Eraser</span>
            </button>
            <button
              className={tool === 'text' ? 'on' : ''}
              aria-pressed={tool === 'text'}
              onClick={() => { commitActiveText(); setTool('text'); }}
              aria-label="Text"
            >
              <Type size={18} />
              <span>Text</span>
            </button>
            <button
              className={tool === 'pan' ? 'on' : ''}
              aria-pressed={tool === 'pan'}
              onClick={() => { commitActiveText(); setTool('pan'); }}
              aria-label="Pan"
            >
              <Hand size={18} />
              <span>Pan</span>
            </button>
          </div>
          <span className="grow" />
          <button className="icon-btn" aria-label="Undo" disabled={!hist.past.length} onClick={() => { commitActiveText(); dispatch({ t: 'undo' }); }}>
            <Undo2 size={20} />
          </button>
          <button className="icon-btn" aria-label="Redo" disabled={!hist.future.length} onClick={() => { commitActiveText(); dispatch({ t: 'redo' }); }}>
            <Redo2 size={20} />
          </button>
          <button
            className="icon-btn"
            aria-label="Clear drawing"
            disabled={!hist.strokes.length && !hist.texts.length}
            onClick={() => { commitActiveText(); dispatch({ t: 'commit', content: { strokes: [], texts: [] } }); }}
          >
            <Trash2 size={20} />
          </button>
        </div>
        <div className={'tool-row ink' + (tool === 'eraser' ? ' dim' : '')}>
          <div className="sizes" role="group" aria-label="Stroke thickness">
            {SIZES.map((size, index) => (
              <button
                key={size.name}
                className={'size' + (index === sizeIdx ? ' on' : '')}
                aria-label={size.name + ' stroke'}
                aria-pressed={index === sizeIdx}
                onClick={() => { commitActiveText(); setSizeIdx(index); }}
              >
                <span style={{ width: 4 + index * 4, height: 4 + index * 4, background: color }} />
              </button>
            ))}
          </div>
          <span className="vsep" />
          <div className="colors" role="group" aria-label="Ink colour">
            {INK_COLORS.map((ink) => (
              <button
                key={ink.value}
                className={'swatch' + (ink.value === color ? ' on' : '')}
                aria-label={ink.name}
                aria-pressed={ink.value === color}
                style={{ ['--ink' as string]: ink.value }}
                onClick={() => {
                  commitActiveText();
                  setColor(ink.value);
                  setTool('pen');
                }}
              />
            ))}
          </div>
        </div>
      </footer>

      {confirm === 'discard' && (
        <ConfirmDialog
          title="Discard changes?"
          message="Your changes to this drawing haven't been saved."
          confirmLabel="Discard"
          danger
          cancelLabel="Keep editing"
          onCancel={() => setConfirm(null)}
          onConfirm={onClose}
        />
      )}
      {confirm === 'delete' && (
        <ConfirmDialog
          title="Delete drawing?"
          message={'The drawing for question ' + q + ' will be removed.'}
          confirmLabel="Delete"
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={doDelete}
        />
      )}
    </div>,
    document.body,
  );
}
