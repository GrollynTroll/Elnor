import { useCallback, useEffect, useRef, useState } from 'react';
import * as db from './db';
import type { DrawingData, DrawingRec, NoteRec, ReviewRec, TomeFolder } from './model';
import { toast } from './toast';

/* ------------------------------ folders ------------------------------ */

export type FoldersState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; folders: db.FolderWithStats[] };

export function useFolders() {
  const [state, setState] = useState<FoldersState>({ status: 'loading' });
  const reload = useCallback(async () => {
    try {
      setState({ status: 'ready', folders: await db.listFolders() });
    } catch (err) {
      setState({ status: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { state, reload };
}

/* ---------------------------- tome folders ---------------------------- */

export function useTomeFolders() {
  const [folders, setFolders] = useState<TomeFolder[]>([]);
  const [loaded, setLoaded] = useState(false);
  const reload = useCallback(async () => {
    try {
      setFolders(await db.listTomeFolders());
    } catch {
      toast('Could not load your folders.');
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { folders, loaded, reload };
}

/* ------------------------------- sheet ------------------------------- */

export type SheetState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: db.SheetData };

export function useSheet(folderId: string) {
  const [state, setState] = useState<SheetState>({ status: 'loading' });
  const ref = useRef<db.SheetData | null>(null);
  const pending = useRef(new Map<number, Promise<void>>());
  const failedAnswers = useRef(new Set<number>());

  /**
   * Waits for every queued answer write. Failed writes are retained so completion
   * cannot silently snapshot an answer that exists only in React state.
   */
  const flush = useCallback(async () => {
    while (pending.current.size > 0) {
      await Promise.all([...pending.current.values()]);
    }
    const failed = [...failedAnswers.current].sort((a, b) => a - b);
    if (failed.length > 0) {
      throw new Error(`Answers could not be saved for questions: ${failed.join(', ')}`);
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await db.loadSheet(folderId);
      ref.current = data;
      setState(data ? { status: 'ready', data } : { status: 'missing' });
    } catch (err) {
      setState({ status: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }, [folderId]);

  useEffect(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  const patch = useCallback((fn: (d: db.SheetData) => db.SheetData) => {
    if (!ref.current) return;
    ref.current = fn(ref.current);
    setState({ status: 'ready', data: ref.current });
  }, []);

  /** Tap an option to select it; tap the selected option again to clear. */
  const selectAnswer = useCallback(
    (q: number, option: number) => {
      const cur = ref.current?.answers[q];
      // Re-tapping the selected option after a failed write retries it instead of
      // interpreting the tap as a request to clear the answer.
      const retryingSame = failedAnswers.current.has(q) && cur === option;
      const next = retryingSame ? option : cur === option ? null : option;
      patch((d) => {
        const answers = { ...d.answers };
        if (next === null) delete answers[q];
        else answers[q] = next;
        return { ...d, answers };
      });

      // Serialize writes for the same question. A newer tap must never be overwritten
      // by an older, slower IndexedDB operation.
      const previous = pending.current.get(q) ?? Promise.resolve();
      const write = previous.then(() => db.setAnswer(folderId, q, next));
      const tracked = write.then(
        () => {
          failedAnswers.current.delete(q);
        },
        () => {
          failedAnswers.current.add(q);
          toast(`Could not save question ${q}. Tap its selected answer again to retry.`);
        },
      );
      pending.current.set(q, tracked);
      void tracked.then(() => {
        if (pending.current.get(q) === tracked) pending.current.delete(q);
      });
    },
    [folderId, patch],
  );

  const saveNote = useCallback(
    async (q: number, text: string) => {
      let rec: NoteRec;
      try {
        rec = await db.saveNote(folderId, q, text);
      } catch (err) {
        toast('Could not save the note.');
        throw err;
      }
      patch((d) => ({ ...d, notes: { ...d.notes, [q]: rec } }));
    },
    [folderId, patch],
  );

  const deleteNote = useCallback(
    async (q: number) => {
      try {
        await db.deleteNote(folderId, q);
      } catch (err) {
        toast('Could not delete the note.');
        throw err;
      }
      patch((d) => {
        const notes = { ...d.notes };
        delete notes[q];
        return { ...d, notes };
      });
    },
    [folderId, patch],
  );

  const saveDrawing = useCallback(
    async (q: number, data: DrawingData) => {
      let rec: DrawingRec;
      try {
        rec = await db.saveDrawing(folderId, q, data);
      } catch (err) {
        toast('Could not save the drawing.');
        throw err;
      }
      patch((d) => ({ ...d, drawings: { ...d.drawings, [q]: rec } }));
    },
    [folderId, patch],
  );

  const deleteDrawing = useCallback(
    async (q: number) => {
      try {
        await db.deleteDrawing(folderId, q);
      } catch (err) {
        toast('Could not delete the drawing.');
        throw err;
      }
      patch((d) => {
        const drawings = { ...d.drawings };
        delete drawings[q];
        return { ...d, drawings };
      });
    },
    [folderId, patch],
  );

  const setHourglassEnd = useCallback(
    async (endAt: number | null) => {
      try {
        await db.setFolderHourglassEnd(folderId, endAt);
        patch((d) => ({ ...d, folder: { ...d.folder, hourglassEndsAt: endAt } }));
        return true;
      } catch {
        toast('Could not update the hourglass.');
        return false;
      }
    },
    [folderId, patch],
  );

  return { state, reload: load, flush, selectAnswer, saveNote, deleteNote, saveDrawing, deleteDrawing, setHourglassEnd };
}

/* ------------------------------ results ------------------------------ */

export type ResultsState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: db.ResultsData };

export function useResults(folderId: string) {
  const [state, setState] = useState<ResultsState>({ status: 'loading' });
  const ref = useRef<db.ResultsData | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await db.loadResults(folderId);
      ref.current = data;
      setState(data ? { status: 'ready', data } : { status: 'missing' });
    } catch (err) {
      setState({ status: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }, [folderId]);

  useEffect(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  const patchReview = useCallback((q: number, rec: ReviewRec | null) => {
    const current = ref.current;
    if (!current) return;
    const reviews = { ...current.reviews };
    if (rec) reviews[q] = rec;
    else delete reviews[q];
    ref.current = { ...current, reviews };
    setState({ status: 'ready', data: ref.current });
  }, []);

  /** Tap an option to mark it as the correct answer; tap it again to clear. */
  const selectCorrect = useCallback(
    (q: number, option: number) => {
      const current = ref.current;
      if (!current) return;
      const existing = current.reviews[q];
      const next = existing?.correct === option ? null : option;
      let updated: ReviewRec | null;

      if (next === null) {
        if (existing && (existing.note !== undefined || existing.drawing !== undefined)) {
          updated = { ...existing, updatedAt: Date.now() };
          delete updated.correct;
        } else {
          updated = null;
        }
      } else {
        updated = {
          ...(existing ?? {}),
          key: `${folderId}:${q}`,
          folderId,
          q,
          correct: next,
          updatedAt: Date.now(),
        };
      }

      patchReview(q, updated);
      db.setReviewAnswer(folderId, q, next).catch(() => {
        toast('Could not save that review. Reloading.');
        void load();
      });
    },
    [folderId, load, patchReview],
  );

  const saveReviewNote = useCallback(
    async (q: number, text: string) => {
      try {
        patchReview(q, await db.saveReviewNote(folderId, q, text));
      } catch (err) {
        toast('Could not save the review note.');
        throw err;
      }
    },
    [folderId, patchReview],
  );

  const deleteReviewNote = useCallback(
    async (q: number) => {
      try {
        patchReview(q, await db.deleteReviewNote(folderId, q));
      } catch (err) {
        toast('Could not delete the review note.');
        throw err;
      }
    },
    [folderId, patchReview],
  );

  const saveReviewDrawing = useCallback(
    async (q: number, data: DrawingData) => {
      try {
        patchReview(q, await db.saveReviewDrawing(folderId, q, data));
      } catch (err) {
        toast('Could not save the review drawing.');
        throw err;
      }
    },
    [folderId, patchReview],
  );

  const deleteReviewDrawing = useCallback(
    async (q: number) => {
      try {
        patchReview(q, await db.deleteReviewDrawing(folderId, q));
      } catch (err) {
        toast('Could not delete the review drawing.');
        throw err;
      }
    },
    [folderId, patchReview],
  );

  const setReviewLock = useCallback(
    async (locked: boolean) => {
      try {
        const submission = await db.setReviewLock(folderId, locked);
        const current = ref.current;
        if (current) {
          ref.current = { ...current, submission };
          setState({ status: 'ready', data: ref.current });
        }
        toast(locked ? 'Review locked' : 'Review unlocked');
      } catch {
        toast(locked ? 'Could not lock the review.' : 'Could not unlock the review.');
      }
    },
    [folderId],
  );

  return {
    state,
    reload: load,
    setReviewLock,
    selectCorrect,
    saveReviewNote,
    deleteReviewNote,
    saveReviewDrawing,
    deleteReviewDrawing,
  };
}