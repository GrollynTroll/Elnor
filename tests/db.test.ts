import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import {
  completeTest, createFolder, deleteDrawing, deleteFolder, deleteNote, deleteReviewDrawing, deleteReviewNote,
  listFolders, loadResults, loadSheet, previewConfigChange, renameFolder, resetDbForTests, saveDrawing, saveNote,
  saveReviewDrawing, saveReviewNote, setAnswer, setFolderHourglassEnd, setReviewAnswer, updateFolderConfig,
} from '../src/db';
import { PAGE_H, PAGE_W } from '../src/model';

beforeEach(() => {
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  resetDbForTests();
});

const drawing = { v: 1 as const, w: PAGE_W, h: PAGE_H, strokes: [{ c: '#000', w: 8, s: true, p: [[1, 2, 0.5], [3, 4, 0.5]] as [number, number, number][] }] };
const drawingWithText = {
  ...drawing,
  texts: [{ id: 'label-1', text: 'A = πr²', x: 50, y: 90, c: '#1C1B18', size: 48 }],
};

describe('folders', () => {
  it('creates, lists newest folders first and renames folders', async () => {
    const a = await createFolder('  Math Tests ', 65, 2);
    await createFolder('Physics', 40, 4);
    expect(a.name).toBe('Math Tests');
    await renameFolder(a.id, 'Maths');
    const list = await listFolders();
    expect(list.map((f) => f.name)).toEqual(['Physics', 'Maths']);
    expect(list[1]).toMatchObject({ questionCount: 65, optionCount: 2, answered: 0 });
  });

  it('persists a tome emblem and its authored questions', async () => {
    const questions = [
      { q: 'Which organelle produces most ATP?', a: ['Nucleus', 'Mitochondrion', 'Ribosome', 'Golgi apparatus'], c: 1 },
    ];
    const tome = await createFolder('Biology Midterm', 1, 4, { icon: 2, questions });
    const loaded = await loadSheet(tome.id);
    expect(loaded?.folder).toMatchObject({ name: 'Biology Midterm', icon: 2, questionCount: 1, optionCount: 4, questions });
  });

  it('counts answered questions and ignores re-selection of the same question', async () => {
    const f = await createFolder('T', 10, 4);
    await setAnswer(f.id, 1, 0);
    await setAnswer(f.id, 1, 2);
    await setAnswer(f.id, 2, 1);
    expect((await listFolders())[0].answered).toBe(2);
    await setAnswer(f.id, 1, null);
    expect((await listFolders())[0].answered).toBe(1);
  });

  it('deletes a folder with everything inside it and leaves other folders alone', async () => {
    const a = await createFolder('A', 5, 3);
    const b = await createFolder('B', 5, 3);
    for (const f of [a, b]) {
      await setAnswer(f.id, 1, 1);
      await saveNote(f.id, 1, 'x');
      await saveDrawing(f.id, 1, drawing);
    }
    await deleteFolder(a.id);
    expect(await loadSheet(a.id)).toBeNull();
    const sheet = await loadSheet(b.id);
    expect(Object.keys(sheet!.answers)).toHaveLength(1);
    expect(Object.keys(sheet!.notes)).toHaveLength(1);
    expect(Object.keys(sheet!.drawings)).toHaveLength(1);
  });
});

describe('notes and drawings are independent', () => {
  it('stores, updates and deletes each without touching the other', async () => {
    const f = await createFolder('T', 5, 4);
    await saveNote(f.id, 3, 'first');
    await saveDrawing(f.id, 3, drawingWithText);
    await saveNote(f.id, 3, 'second');
    let s = (await loadSheet(f.id))!;
    expect(s.notes[3].text).toBe('second');
    expect(s.drawings[3].data.strokes[0].p).toEqual(drawing.strokes[0].p);
    expect(s.drawings[3].data.texts).toEqual(drawingWithText.texts);
    await deleteNote(f.id, 3);
    s = (await loadSheet(f.id))!;
    expect(s.notes[3]).toBeUndefined();
    expect(s.drawings[3]).toBeDefined();
    await deleteDrawing(f.id, 3);
    expect((await loadSheet(f.id))!.drawings[3]).toBeUndefined();
  });

  it('persists text-only drawings without requiring a stroke', async () => {
    const f = await createFolder('Text', 2, 4);
    const textOnly = {
      v: 1 as const,
      w: PAGE_W,
      h: PAGE_H,
      strokes: [],
      texts: [{ id: 'text-only', text: 'Remember this', x: 120, y: 180, c: '#1C1B18', size: 48 }],
    };
    await saveDrawing(f.id, 1, textOnly);
    expect((await loadSheet(f.id))!.drawings[1].data).toEqual(textOnly);
  });
});

describe('editing a folder configuration', () => {
  it('keeps every answer when only growing the sheet', async () => {
    const f = await createFolder('T', 10, 2);
    await setAnswer(f.id, 1, 0);
    await setAnswer(f.id, 10, 1);
    const impact = await previewConfigChange(f.id, 20, 5);
    expect(impact).toMatchObject({ answers: 0, notes: 0, drawings: 0, removedFrom: null });
    await updateFolderConfig(f.id, 'T', 20, 5);
    const s = (await loadSheet(f.id))!;
    expect(s.answers).toEqual({ 1: 0, 10: 1 });
    expect(s.folder).toMatchObject({ questionCount: 20, optionCount: 5 });
  });

  it('reports and removes only what no longer fits when shrinking', async () => {
    const f = await createFolder('T', 10, 5);
    await setAnswer(f.id, 2, 4); // E
    await setAnswer(f.id, 3, 1); // B
    await setAnswer(f.id, 9, 0); // beyond new length
    await saveNote(f.id, 9, 'gone');
    await saveNote(f.id, 3, 'stays');
    await saveDrawing(f.id, 10, drawing);

    const impact = await previewConfigChange(f.id, 5, 4);
    expect(impact).toEqual({ answers: 2, notes: 1, drawings: 1, removedFrom: 6, removedOptions: ['E'] });

    await updateFolderConfig(f.id, 'Renamed', 5, 4);
    const s = (await loadSheet(f.id))!;
    expect(s.answers).toEqual({ 3: 1 });
    expect(Object.keys(s.notes)).toEqual(['3']);
    expect(s.drawings).toEqual({});
    expect(s.folder.name).toBe('Renamed');
  });
});


describe('completed tests are immutable', () => {
  it('freezes answers, notes, drawings and the hourglass in the submission', async () => {
    const f = await createFolder('Frozen test', 3, 4);
    await setAnswer(f.id, 1, 2);
    await saveNote(f.id, 1, 'Submitted note');
    await saveDrawing(f.id, 1, drawing);

    const submitted = await completeTest(f.id);
    expect(submitted).toMatchObject({
      folderId: f.id,
      questionCount: 3,
      optionCount: 4,
      answers: { 1: 2 },
      notes: { 1: { text: 'Submitted note' } },
      drawings: { 1: drawing },
    });

    await expect(setAnswer(f.id, 1, 3)).rejects.toThrow(/completed/i);
    await expect(saveNote(f.id, 1, 'Changed note')).rejects.toThrow(/completed/i);
    await expect(deleteNote(f.id, 1)).rejects.toThrow(/completed/i);
    await expect(saveDrawing(f.id, 1, drawingWithText)).rejects.toThrow(/completed/i);
    await expect(deleteDrawing(f.id, 1)).rejects.toThrow(/completed/i);
    await expect(setFolderHourglassEnd(f.id, Date.now() + 60_000)).rejects.toThrow(/completed/i);
    await expect(updateFolderConfig(f.id, 'Changed', 4, 4)).rejects.toThrow(/completed/i);

    // Renaming remains allowed, but none of the submitted content may change.
    await renameFolder(f.id, 'Renamed after submission');
    const live = await loadSheet(f.id);
    expect(live?.folder.name).toBe('Renamed after submission');
    expect(live?.answers).toEqual({ 1: 2 });
    expect(live?.notes[1].text).toBe('Submitted note');
    expect(live?.drawings[1].data).toEqual(drawing);

    const results = await loadResults(f.id);
    expect(results?.submission).toEqual(submitted);
  });

  it('saves review notes and drawings without changing the submitted snapshot', async () => {
    const f = await createFolder('Study review', 3, 4);
    await setAnswer(f.id, 1, 2);
    await saveNote(f.id, 1, 'Submitted note');
    await saveDrawing(f.id, 1, drawing);

    const submitted = await completeTest(f.id);
    expect(submitted).not.toBeNull();

    const changedNote = await saveReviewNote(f.id, 1, 'Correct formula: A = πr²');
    const changedDrawing = await saveReviewDrawing(f.id, 1, drawingWithText);
    expect(changedNote.note).toBe('Correct formula: A = πr²');
    expect(changedDrawing.drawing).toEqual(drawingWithText);

    // New review material can also be added to a question that had none during the test.
    await saveReviewNote(f.id, 2, 'Remember the quadratic formula.');
    await saveReviewDrawing(f.id, 2, drawing);

    // Deleting submitted material in review hides it without rewriting the snapshot.
    const hiddenNote = await deleteReviewNote(f.id, 1);
    const hiddenDrawing = await deleteReviewDrawing(f.id, 1);
    expect(hiddenNote.note).toBeNull();
    expect(hiddenDrawing.drawing).toBeNull();

    await setReviewAnswer(f.id, 2, 3);
    expect((await listFolders()).find((folder) => folder.id === f.id)?.reviewed).toBe(1);
    await setReviewAnswer(f.id, 2, null);

    const results = await loadResults(f.id);
    expect(results?.submission).toEqual(submitted);
    expect(results?.submission?.notes[1]?.text).toBe('Submitted note');
    expect(results?.submission?.drawings[1]).toEqual(drawing);
    expect(results?.reviews[1]).toMatchObject({ note: null, drawing: null });
    expect(results?.reviews[1]?.correct).toBeUndefined();
    expect(results?.reviews[2]).toMatchObject({
      note: 'Remember the quadratic formula.',
      drawing,
    });
    // Annotation-only rows must not inflate the answer-review progress count.
    expect((await listFolders()).find((folder) => folder.id === f.id)?.reviewed).toBe(0);
  });

  it('returns the original snapshot when completion is requested again', async () => {
    const f = await createFolder('Idempotent completion', 2, 3);
    await setAnswer(f.id, 1, 1);
    const first = await completeTest(f.id);

    // A repeated completion must not take a new snapshot or overwrite the first.
    const second = await completeTest(f.id);
    expect(second).toEqual(first);
    expect(second?.answers).toEqual({ 1: 1 });
  });
});
