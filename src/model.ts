export const MIN_QUESTIONS = 1;
export const MAX_QUESTIONS = 500;
export const OPTION_COUNTS = [2, 3, 4, 5] as const;

export interface TomeQuestion {
  q: string;
  a: string[];
  c: number;
}

export interface Folder {
  id: string;
  name: string;
  questionCount: number;
  optionCount: number;
  /** Optional per-tome countdown duration and its persisted absolute end time. */
  timeLimitSeconds?: number | null;
  hourglassEndsAt?: number | null;
  /** Optional emblem and authored quiz content for tomes created in Forge. */
  icon?: number;
  questions?: TomeQuestion[];
  /** Library folder the tome lives in. Missing or unknown means the default Library. */
  tomeFolderId?: string | null;
  /** Set once the test is completed; the submitted answers are then frozen. */
  completedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

/** A user-created folder in the library that groups tomes. */
export interface TomeFolder {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

/** \`a\` is the zero-based option index (0 = A). */
export interface AnswerRec {
  key: string;
  folderId: string;
  q: number;
  a: number;
}

export interface NoteRec {
  key: string;
  folderId: string;
  q: number;
  text: string;
  updatedAt: number;
}

/**
 * One pen stroke, stored as raw input points so it can be re-rendered
 * identically on any screen. \`p\` holds [x, y, pressure] in page units.
 * \`s\` is true when pressure was simulated (mouse / finger).
 */
export interface Stroke {
  c: string;
  w: number;
  p: [number, number, number][];
  s: boolean;
}

/** Editable text placed on the drawing page, stored in page coordinates. */
export interface DrawingText {
  id: string;
  text: string;
  x: number;
  y: number;
  c: string;
  size: number;
  /** Rotation in degrees; optional for backward compatibility with existing drawings. */
  rotation?: number;
}

/**
 * \`texts\` is optional so drawings saved by earlier versions remain valid.
 * Zoom is deliberately not persisted: it is a viewport preference, not content.
 */
export interface DrawingData {
  v: 1;
  w: number;
  h: number;
  strokes: Stroke[];
  texts?: DrawingText[];
}

export interface DrawingRec {
  key: string;
  folderId: string;
  q: number;
  data: DrawingData;
  updatedAt: number;
}

/**
 * Immutable snapshot taken when a test is completed. Review annotations never
 * touch it, so the original answers, notes and drawings stay exactly as submitted.
 */
export interface SubmissionRec {
  folderId: string;
  completedAt: number;
  questionCount: number;
  optionCount: number;
  answers: Record<number, number>;
  notes: Record<number, { text: string; updatedAt: number }>;
  drawings: Record<number, DrawingData>;
  /** Set by the person to stop review edits until they unlock it. */
  reviewLocked?: boolean;
}

/**
 * Post-test review data for one question. The correct answer and study annotations
 * are separate from the immutable submission. Missing note/drawing means "use the
 * submitted content"; null means the person intentionally removed that content.
 */
export interface ReviewRec {
  key: string;
  folderId: string;
  q: number;
  /** Zero-based option index of the correct answer, if it has been reviewed. */
  correct?: number;
  /** Review-time override; null hides a note from the original submission. */
  note?: string | null;
  /** Review-time override; null hides a drawing from the original submission. */
  drawing?: DrawingData | null;
  updatedAt: number;
}

export interface ConfigImpact {
  answers: number;
  notes: number;
  drawings: number;
  /** Highest question number that survives, and the first that is removed. */
  removedFrom: number | null;
  removedOptions: string[];
}

export const PAGE_W = 1000;
export const PAGE_H = 1600;

export const letter = (i: number): string => String.fromCharCode(65 + i);
export const letters = (n: number): string[] => Array.from({ length: n }, (_, i) => letter(i));
export const recKey = (folderId: string, q: number): string => folderId + ':' + q;

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export const MAX_TOME_FOLDER_NAME = 40;
/** Names that already mean something in the library selector. */
const RESERVED_TOME_FOLDER_NAMES = ['all', 'library'];

/** Returns a message when `name` cannot be used for a tome folder, otherwise null. */
export function tomeFolderNameError(name: string, existing: readonly TomeFolder[], ignoreId?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Give the folder a name.';
  if (trimmed.length > MAX_TOME_FOLDER_NAME) return `Use ${MAX_TOME_FOLDER_NAME} characters or fewer.`;
  const lower = trimmed.toLocaleLowerCase();
  if (RESERVED_TOME_FOLDER_NAMES.includes(lower)) return `“${trimmed}” is already used by the library.`;
  if (existing.some((f) => f.id !== ignoreId && f.name.trim().toLocaleLowerCase() === lower)) {
    return 'A folder with that name already exists.';
  }
  return null;
}

/** The folder a tome really belongs to: unknown or missing ids fall back to the Library (null). */
export function effectiveTomeFolderId(tome: Pick<Folder, 'tomeFolderId'>, folders: readonly TomeFolder[]): string | null {
  const id = tome.tomeFolderId ?? null;
  return id !== null && folders.some((f) => f.id === id) ? id : null;
}

export type ReviewState = 'pending' | 'right' | 'wrong' | 'unanswered';

/** How one question stands once the correct answer (if any) is known. */
export function reviewState(answer: number | undefined, correct: number | undefined): ReviewState {
  if (correct === undefined) return 'pending';
  if (answer === undefined) return 'unanswered';
  return answer === correct ? 'right' : 'wrong';
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function plural(n: number, one: string, many = one + 's'): string {
  return n + ' ' + (n === 1 ? one : many);
}


/** Emblems offered by the Tome Forge screen. */
export const TOME_EMBLEMS = [
  { n: 'Shield', d: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z' },
  { n: 'Spellbook', d: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM8 4v13' },
  { n: 'Gem', d: 'M6 4h12l4 6-10 11L2 10zM2 10h20' },
  { n: 'Sword', d: 'M12 2l2.2 3v9.5H9.8V5zM7 14.5h10M12 14.5V21' },
  { n: 'Potion', d: 'M9 3h6M10 3v5l-5 9a3 3 0 0 0 2.6 4.5h8.8A3 3 0 0 0 19 17l-5-9V3M7.5 14h9' },
  { n: 'Scroll', d: 'M6 4h12v13a3 3 0 0 0 3 3H9a3 3 0 0 1-3-3zM6 4a2 2 0 0 0-2 2v1h2M10 8h5M10 12h5' },
  { n: 'Crown', d: 'M3 18L2 7l5.5 4.5L12 4l4.5 7.5L22 7l-1 11zM4 21h16' },
  { n: 'Key', d: 'M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM11 11l9 9M16 16l2-2M18.5 18.5l2-2' },
  { n: 'Moon', d: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z' },
  { n: 'Flame', d: 'M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z' },
  { n: 'Castle', d: 'M4.5 21V6h3v3h3V6h3v3h3V6h3v15zM10 21v-5h4v5' },
  { n: 'Wand', d: 'M4 20L16 8M15 3l1.2 2.3 2.3 1.2-2.3 1.2L15 10l-1.2-2.3-2.3-1.2 2.3-1.2zM19 14l.7 1.3 1.3.7-1.3.7L19 18l-.7-1.3-1.3-.7 1.3-.7z' },
  { n: 'Star', d: 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z' },
  { n: 'Leaf', d: 'M5 19C5 10 10 5 20 4c0 10-5 15-14 15zM5 19l8-8' },
  { n: 'Crystal orb', d: 'M12 3a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM8 21h8M9.5 8.5a4 4 0 0 1 3-1.5' },
] as const;
