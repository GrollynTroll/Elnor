import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  type AnswerRec,
  type ConfigImpact,
  type DrawingData,
  type DrawingRec,
  type Folder,
  type NoteRec,
  type ReviewRec,
  type SubmissionRec,
  type TomeFolder,
  type TomeQuestion,
  letter,
  newId,
  recKey,
  tomeFolderNameError,
} from './model';

interface Schema extends DBSchema {
  folders: { key: string; value: Folder };
  answers: { key: string; value: AnswerRec; indexes: { byFolder: string } };
  notes: { key: string; value: NoteRec; indexes: { byFolder: string } };
  drawings: { key: string; value: DrawingRec; indexes: { byFolder: string } };
  tomeFolders: { key: string; value: TomeFolder };
  submissions: { key: string; value: SubmissionRec };
  reviews: { key: string; value: ReviewRec; indexes: { byFolder: string } };
}

export type Db = IDBPDatabase<Schema>;

let dbPromise: Promise<Db> | null = null;

export function getDb(): Promise<Db> {
  if (!dbPromise) {
    dbPromise = openDB<Schema>('elnora', 2, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          db.createObjectStore('folders', { keyPath: 'id' });
          for (const name of ['answers', 'notes', 'drawings'] as const) {
            const store = db.createObjectStore(name, { keyPath: 'key' });
            store.createIndex('byFolder', 'folderId');
          }
        }
        // v2 only adds stores: every existing tome, answer, note and drawing is untouched.
        if (oldVersion < 2) {
          db.createObjectStore('tomeFolders', { keyPath: 'id' });
          db.createObjectStore('submissions', { keyPath: 'folderId' });
          const reviews = db.createObjectStore('reviews', { keyPath: 'key' });
          reviews.createIndex('byFolder', 'folderId');
        }
      },
    }).catch((err) => {
      dbPromise = null; // allow a retry
      throw err;
    });
  }
  return dbPromise;
}

/** Test hook: forget the cached connection. */
export function resetDbForTests(): void {
  dbPromise = null;
}

export async function requestPersistence(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* best effort */
  }
}

/* ------------------------------ folders ------------------------------ */

export interface FolderWithStats extends Folder {
  answered: number;
  noted: number;
  /** Questions whose correct answer has been picked during review. */
  reviewed: number;
}

export async function listFolders(): Promise<FolderWithStats[]> {
  const db = await getDb();
  const folders = await db.getAll('folders');
  folders.sort((a, b) => b.createdAt - a.createdAt);
  return Promise.all(
    folders.map(async (f) => ({
      ...f,
      answered: await db.countFromIndex('answers', 'byFolder', f.id),
      noted:
        (await db.countFromIndex('notes', 'byFolder', f.id)) +
        (await db.countFromIndex('drawings', 'byFolder', f.id)),
      reviewed: (await db.getAllFromIndex('reviews', 'byFolder', f.id)).filter((r) => r.correct !== undefined).length,
    })),
  );
}

export async function getFolder(id: string): Promise<Folder | undefined> {
  return (await getDb()).get('folders', id);
}

export async function createFolder(
  name: string,
  questionCount: number,
  optionCount: number,
  tome?: { icon?: number; questions?: TomeQuestion[]; timeLimitSeconds?: number | null; tomeFolderId?: string | null },
): Promise<Folder> {
  const now = Date.now();
  const db = await getDb();
  // A folder deleted while the creator was open must not leave the tome pointing at nothing.
  const tomeFolderId = tome?.tomeFolderId && (await db.get('tomeFolders', tome.tomeFolderId)) ? tome.tomeFolderId : null;
  const folder: Folder = {
    id: newId(),
    name: name.trim(),
    questionCount,
    optionCount,
    ...(tome?.icon !== undefined ? { icon: tome.icon } : {}),
    ...(tome?.questions ? { questions: tome.questions } : {}),
    ...(tome?.timeLimitSeconds !== undefined ? { timeLimitSeconds: tome.timeLimitSeconds } : {}),
    ...(tomeFolderId ? { tomeFolderId } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await db.put('folders', folder);
  return folder;
}

export async function setFolderHourglassEnd(id: string, endAt: number | null): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('folders', 'readwrite');
  const folder = await tx.store.get(id);
  if (!folder) {
    await tx.done;
    return;
  }
  if (folder.completedAt) {
    await tx.done;
    throw new Error('A completed test cannot be modified.');
  }
  await tx.store.put({ ...folder, hourglassEndsAt: endAt, updatedAt: Date.now() });
  await tx.done;
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const db = await getDb();
  const folder = await db.get('folders', id);
  if (!folder) return;
  await db.put('folders', { ...folder, name: name.trim(), updatedAt: Date.now() });
}

/** What would be lost if the folder were reconfigured. Never mutates. */
export async function previewConfigChange(
  id: string,
  questionCount: number,
  optionCount: number,
): Promise<ConfigImpact> {
  const db = await getDb();
  const [answers, notes, drawings] = await Promise.all([
    db.getAllFromIndex('answers', 'byFolder', id),
    db.getAllFromIndex('notes', 'byFolder', id),
    db.getAllFromIndex('drawings', 'byFolder', id),
  ]);
  const lostAnswers = answers.filter((r) => r.q > questionCount || r.a >= optionCount);
  const lostNotes = notes.filter((r) => r.q > questionCount);
  const lostDrawings = drawings.filter((r) => r.q > questionCount);
  const removedOptions = [...new Set(answers.filter((r) => r.a >= optionCount && r.q <= questionCount).map((r) => letter(r.a)))].sort();
  const removedQ = [...answers, ...notes, ...drawings].filter((r) => r.q > questionCount);
  return {
    answers: lostAnswers.length,
    notes: lostNotes.length,
    drawings: lostDrawings.length,
    removedFrom: removedQ.length ? questionCount + 1 : null,
    removedOptions,
  };
}

/** Applies a new configuration in one transaction, keeping everything that still fits. */
export async function updateFolderConfig(
  id: string,
  name: string,
  questionCount: number,
  optionCount: number,
  timeLimitSeconds?: number | null,
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'answers', 'notes', 'drawings'], 'readwrite');
  const folder = await tx.objectStore('folders').get(id);
  if (!folder) {
    await tx.done;
    return;
  }
  if (folder.completedAt) {
    // The submitted test is frozen; only renaming is allowed after completion.
    await tx.done;
    throw new Error('A completed test cannot be reconfigured.');
  }
  const answers = await tx.objectStore('answers').index('byFolder').getAll(id);
  for (const r of answers) {
    if (r.q > questionCount || r.a >= optionCount) await tx.objectStore('answers').delete(r.key);
  }
  for (const storeName of ['notes', 'drawings'] as const) {
    const rows = await tx.objectStore(storeName).index('byFolder').getAll(id);
    for (const r of rows) if (r.q > questionCount) await tx.objectStore(storeName).delete(r.key);
  }
  const updatedFolder: Folder = {
    ...folder,
    name: name.trim(),
    questionCount,
    optionCount,
    updatedAt: Date.now(),
  };
  if (timeLimitSeconds !== undefined) {
    if (timeLimitSeconds !== folder.timeLimitSeconds) updatedFolder.hourglassEndsAt = null;
    updatedFolder.timeLimitSeconds = timeLimitSeconds;
  }
  await tx.objectStore('folders').put(updatedFolder);
  await tx.done;
}

export async function deleteFolder(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'answers', 'notes', 'drawings', 'submissions', 'reviews'], 'readwrite');
  await tx.objectStore('folders').delete(id);
  await tx.objectStore('submissions').delete(id);
  for (const storeName of ['answers', 'notes', 'drawings', 'reviews'] as const) {
    const keys = await tx.objectStore(storeName).index('byFolder').getAllKeys(id);
    for (const key of keys) await tx.objectStore(storeName).delete(key);
  }
  await tx.done;
}

/* ------------------------------- sheet ------------------------------- */

export interface SheetData {
  folder: Folder;
  answers: Record<number, number>;
  notes: Record<number, NoteRec>;
  drawings: Record<number, DrawingRec>;
}

export async function loadSheet(folderId: string): Promise<SheetData | null> {
  const db = await getDb();
  const folder = await db.get('folders', folderId);
  if (!folder) return null;
  const [a, n, d] = await Promise.all([
    db.getAllFromIndex('answers', 'byFolder', folderId),
    db.getAllFromIndex('notes', 'byFolder', folderId),
    db.getAllFromIndex('drawings', 'byFolder', folderId),
  ]);
  return {
    folder,
    answers: Object.fromEntries(a.map((r) => [r.q, r.a])),
    notes: Object.fromEntries(n.map((r) => [r.q, r])),
    drawings: Object.fromEntries(d.map((r) => [r.q, r])),
  };
}

export async function setAnswer(folderId: string, q: number, a: number | null): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'answers'], 'readwrite');
  const folder = await tx.objectStore('folders').get(folderId);
  if (!folder) {
    await tx.done;
    throw new Error('This tome no longer exists.');
  }
  if (folder.completedAt) {
    await tx.done;
    throw new Error('A completed test cannot be modified.');
  }
  if (!Number.isInteger(q) || q < 1 || q > folder.questionCount) {
    await tx.done;
    throw new Error('That question does not exist.');
  }
  if (a !== null && (!Number.isInteger(a) || a < 0 || a >= folder.optionCount)) {
    await tx.done;
    throw new Error('That option does not exist.');
  }
  const key = recKey(folderId, q);
  if (a === null) await tx.objectStore('answers').delete(key);
  else await tx.objectStore('answers').put({ key, folderId, q, a });
  await tx.done;
}

export async function saveNote(folderId: string, q: number, text: string): Promise<NoteRec> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'notes'], 'readwrite');
  const folder = await tx.objectStore('folders').get(folderId);
  if (!folder) {
    await tx.done;
    throw new Error('This tome no longer exists.');
  }
  if (folder.completedAt) {
    await tx.done;
    throw new Error('A completed test cannot be modified.');
  }
  if (!Number.isInteger(q) || q < 1 || q > folder.questionCount) {
    await tx.done;
    throw new Error('That question does not exist.');
  }
  const rec: NoteRec = { key: recKey(folderId, q), folderId, q, text, updatedAt: Date.now() };
  await tx.objectStore('notes').put(rec);
  await tx.done;
  return rec;
}

export async function deleteNote(folderId: string, q: number): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'notes'], 'readwrite');
  const folder = await tx.objectStore('folders').get(folderId);
  if (!folder) {
    await tx.done;
    throw new Error('This tome no longer exists.');
  }
  if (folder.completedAt) {
    await tx.done;
    throw new Error('A completed test cannot be modified.');
  }
  if (!Number.isInteger(q) || q < 1 || q > folder.questionCount) {
    await tx.done;
    throw new Error('That question does not exist.');
  }
  await tx.objectStore('notes').delete(recKey(folderId, q));
  await tx.done;
}

export async function saveDrawing(folderId: string, q: number, data: DrawingData): Promise<DrawingRec> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'drawings'], 'readwrite');
  const folder = await tx.objectStore('folders').get(folderId);
  if (!folder) {
    await tx.done;
    throw new Error('This tome no longer exists.');
  }
  if (folder.completedAt) {
    await tx.done;
    throw new Error('A completed test cannot be modified.');
  }
  if (!Number.isInteger(q) || q < 1 || q > folder.questionCount) {
    await tx.done;
    throw new Error('That question does not exist.');
  }
  const rec: DrawingRec = { key: recKey(folderId, q), folderId, q, data, updatedAt: Date.now() };
  await tx.objectStore('drawings').put(rec);
  await tx.done;
  return rec;
}

export async function deleteDrawing(folderId: string, q: number): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'drawings'], 'readwrite');
  const folder = await tx.objectStore('folders').get(folderId);
  if (!folder) {
    await tx.done;
    throw new Error('This tome no longer exists.');
  }
  if (folder.completedAt) {
    await tx.done;
    throw new Error('A completed test cannot be modified.');
  }
  if (!Number.isInteger(q) || q < 1 || q > folder.questionCount) {
    await tx.done;
    throw new Error('That question does not exist.');
  }
  await tx.objectStore('drawings').delete(recKey(folderId, q));
  await tx.done;
}

/* ------------------------ completion and review ----------------------- */

/**
 * Freezes the test: copies the answers, notes and drawings into an immutable
 * submission and marks the tome completed. Calling it again returns the
 * existing submission, so a snapshot can never be replaced.
 */
export async function completeTest(folderId: string): Promise<SubmissionRec | null> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'answers', 'notes', 'drawings', 'submissions'], 'readwrite');
  const folder = await tx.objectStore('folders').get(folderId);
  if (!folder) {
    await tx.done;
    return null;
  }
  const existing = await tx.objectStore('submissions').get(folderId);
  if (existing) {
    await tx.done;
    return existing;
  }
  const answers = await tx.objectStore('answers').index('byFolder').getAll(folderId);
  const notes = await tx.objectStore('notes').index('byFolder').getAll(folderId);
  const drawings = await tx.objectStore('drawings').index('byFolder').getAll(folderId);
  const completedAt = Date.now();
  const submission: SubmissionRec = {
    folderId,
    completedAt,
    questionCount: folder.questionCount,
    optionCount: folder.optionCount,
    answers: Object.fromEntries(
      answers.filter((r) => r.q <= folder.questionCount && r.a < folder.optionCount).map((r) => [r.q, r.a]),
    ),
    notes: Object.fromEntries(
      notes.filter((r) => r.q <= folder.questionCount).map((r) => [r.q, { text: r.text, updatedAt: r.updatedAt }]),
    ),
    drawings: Object.fromEntries(drawings.filter((r) => r.q <= folder.questionCount).map((r) => [r.q, r.data])),
  };
  await tx.objectStore('submissions').put(submission);
  await tx.objectStore('folders').put({ ...folder, completedAt, updatedAt: completedAt });
  await tx.done;
  return submission;
}

export interface ResultsData {
  folder: Folder;
  submission: SubmissionRec | null;
  reviews: Record<number, ReviewRec>;
}

export async function loadResults(folderId: string): Promise<ResultsData | null> {
  const db = await getDb();
  const folder = await db.get('folders', folderId);
  if (!folder) return null;
  const [submission, reviews] = await Promise.all([
    db.get('submissions', folderId),
    db.getAllFromIndex('reviews', 'byFolder', folderId),
  ]);
  return {
    folder,
    submission: submission ?? null,
    reviews: Object.fromEntries(reviews.map((r) => [r.q, r])),
  };
}

/** Locks or unlocks the review of a completed test. */
export async function setReviewLock(folderId: string, locked: boolean): Promise<SubmissionRec> {
  const db = await getDb();
  const tx = db.transaction('submissions', 'readwrite');
  const submission = await tx.store.get(folderId);
  if (!submission) {
    await tx.done;
    throw new Error('This test has not been completed yet.');
  }
  const next: SubmissionRec = { ...submission, reviewLocked: locked };
  await tx.store.put(next);
  await tx.done;
  return next;
}

/**
 * Writes review-only study material. It requires a completed submission and
 * merges with any correct-answer choice already saved for this question.
 */
async function updateReviewAnnotation(
  folderId: string,
  q: number,
  patch: Partial<Pick<ReviewRec, 'note' | 'drawing'>>,
): Promise<ReviewRec> {
  const db = await getDb();
  const tx = db.transaction(['submissions', 'reviews'], 'readwrite');
  const submission = await tx.objectStore('submissions').get(folderId);
  if (!submission) {
    await tx.done;
    throw new Error('This test has not been completed yet.');
  }
  if (submission.reviewLocked) {
    await tx.done;
    throw new Error('This review is locked.');
  }
  if (!Number.isInteger(q) || q < 1 || q > submission.questionCount) {
    await tx.done;
    throw new Error('That question does not exist.');
  }
  const key = recKey(folderId, q);
  const existing = await tx.objectStore('reviews').get(key);
  const rec: ReviewRec = {
    ...(existing ?? {}),
    key,
    folderId,
    q,
    ...patch,
    updatedAt: Date.now(),
  };
  await tx.objectStore('reviews').put(rec);
  await tx.done;
  return rec;
}

/** Add or replace the note that belongs to a completed-test review. */
export function saveReviewNote(folderId: string, q: number, text: string): Promise<ReviewRec> {
  return updateReviewAnnotation(folderId, q, { note: text });
}

/** Hide a submitted or review-time note without changing the original submission. */
export function deleteReviewNote(folderId: string, q: number): Promise<ReviewRec> {
  return updateReviewAnnotation(folderId, q, { note: null });
}

/** Add or replace a drawing that belongs to a completed-test review. */
export function saveReviewDrawing(folderId: string, q: number, data: DrawingData): Promise<ReviewRec> {
  return updateReviewAnnotation(folderId, q, { drawing: data });
}

/** Hide a submitted or review-time drawing without changing the original submission. */
export function deleteReviewDrawing(folderId: string, q: number): Promise<ReviewRec> {
  return updateReviewAnnotation(folderId, q, { drawing: null });
}

/**
 * Records (or clears, with null) the correct answer for one question.
 * Review annotations are preserved when a correct answer is changed or cleared.
 */
export async function setReviewAnswer(folderId: string, q: number, correct: number | null): Promise<ReviewRec | null> {
  const db = await getDb();
  const tx = db.transaction(['submissions', 'reviews'], 'readwrite');
  const submission = await tx.objectStore('submissions').get(folderId);
  if (!submission) {
    await tx.done;
    throw new Error('This test has not been completed yet.');
  }
  if (submission.reviewLocked) {
    await tx.done;
    throw new Error('This review is locked.');
  }
  if (!Number.isInteger(q) || q < 1 || q > submission.questionCount) {
    await tx.done;
    throw new Error('That question does not exist.');
  }
  if (correct !== null && (!Number.isInteger(correct) || correct < 0 || correct >= submission.optionCount)) {
    await tx.done;
    throw new Error('That option does not exist.');
  }

  const store = tx.objectStore('reviews');
  const key = recKey(folderId, q);
  const existing = await store.get(key);

  if (correct === null) {
    if (!existing) {
      await tx.done;
      return null;
    }
    const rec: ReviewRec = { ...existing, updatedAt: Date.now() };
    delete rec.correct;
    if (rec.note === undefined && rec.drawing === undefined) {
      await store.delete(key);
      await tx.done;
      return null;
    }
    await store.put(rec);
    await tx.done;
    return rec;
  }

  const rec: ReviewRec = {
    ...(existing ?? {}),
    key,
    folderId,
    q,
    correct,
    updatedAt: Date.now(),
  };
  await store.put(rec);
  await tx.done;
  return rec;
}

/* ---------------------------- tome folders ---------------------------- */

export async function listTomeFolders(): Promise<TomeFolder[]> {
  const folders = await (await getDb()).getAll('tomeFolders');
  folders.sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name));
  return folders;
}

export async function createTomeFolder(name: string): Promise<TomeFolder> {
  const db = await getDb();
  const problem = tomeFolderNameError(name, await db.getAll('tomeFolders'));
  if (problem) throw new Error(problem);
  const now = Date.now();
  const folder: TomeFolder = { id: newId(), name: name.trim(), createdAt: now, updatedAt: now };
  await db.put('tomeFolders', folder);
  return folder;
}

export async function renameTomeFolder(id: string, name: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('tomeFolders', 'readwrite');
  const folder = await tx.store.get(id);
  if (!folder) {
    await tx.done;
    return;
  }
  const problem = tomeFolderNameError(name, await tx.store.getAll(), id);
  if (problem) {
    await tx.done;
    throw new Error(problem);
  }
  await tx.store.put({ ...folder, name: name.trim(), updatedAt: Date.now() });
  await tx.done;
}

/**
 * Deletes a folder and moves every tome in it to `moveTo` (null = Library) in the
 * same transaction. Tomes are never deleted. Returns how many tomes moved.
 */
export async function deleteTomeFolder(id: string, moveTo: string | null): Promise<number> {
  const db = await getDb();
  const tx = db.transaction(['tomeFolders', 'folders'], 'readwrite');
  const target = moveTo && moveTo !== id && (await tx.objectStore('tomeFolders').get(moveTo)) ? moveTo : null;
  const tomes = await tx.objectStore('folders').getAll();
  let moved = 0;
  for (const tome of tomes) {
    if (tome.tomeFolderId !== id) continue;
    await tx.objectStore('folders').put(withTomeFolder(tome, target));
    moved++;
  }
  await tx.objectStore('tomeFolders').delete(id);
  await tx.done;
  return moved;
}

/** Moves a tome into a folder (null = Library). Nothing else about the tome changes. */
export async function moveTome(tomeId: string, tomeFolderId: string | null): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['folders', 'tomeFolders'], 'readwrite');
  const tome = await tx.objectStore('folders').get(tomeId);
  if (!tome) {
    await tx.done;
    return;
  }
  const target = tomeFolderId && (await tx.objectStore('tomeFolders').get(tomeFolderId)) ? tomeFolderId : null;
  await tx.objectStore('folders').put(withTomeFolder(tome, target));
  await tx.done;
}

function withTomeFolder(tome: Folder, tomeFolderId: string | null): Folder {
  const next: Folder = { ...tome, updatedAt: Date.now() };
  if (tomeFolderId) next.tomeFolderId = tomeFolderId;
  else delete next.tomeFolderId;
  return next;
}
