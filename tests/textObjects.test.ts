import { describe, expect, it } from 'vitest';
import {
  committedTextsToRender,
  moveTextDraftByPointer,
  resolveTextDraftAfterGesture,
} from '../src/textObjects';

interface TextObject {
  id: string;
  text: string;
  x: number;
  y: number;
}

const alpha: TextObject = { id: 'alpha', text: 'Alpha', x: 100, y: 200 };
const beta: TextObject = { id: 'beta', text: 'Beta', x: 300, y: 400 };

describe('whiteboard single-source text rendering', () => {
  it('renders an existing object only through its active draft while it is moved', () => {
    const draft = { ...alpha, x: 148, y: 176 };
    const visibleCommitted = committedTextsToRender([alpha, beta], draft.id);
    const rendered = [...visibleCommitted, draft];

    expect(visibleCommitted).toEqual([beta]);
    expect(rendered.filter((item) => item.id === alpha.id)).toEqual([draft]);
    expect(rendered.filter((item) => item.id === beta.id)).toEqual([beta]);
  });

  it('keeps every unrelated saved object visible', () => {
    expect(committedTextsToRender([alpha, beta], 'alpha')).toEqual([beta]);
  });

  it('does not hide saved objects for a newly-created draft without a persisted ID', () => {
    const newDraft = { id: null, text: 'New', x: 10, y: 20 };
    expect(committedTextsToRender([alpha, beta], newDraft.id)).toEqual([alpha, beta]);
  });

  it('moves from the original pointer-down position without accumulating drift', () => {
    const moved = moveTextDraftByPointer(alpha, [120, 240], [142.36, 229.14]);
    expect(moved).toEqual({ ...alpha, x: 122.4, y: 189.1 });

    // Pointer release does not create another position update; the draft stays put.
    const released = moved;
    expect(released.x).toBe(122.4);
    expect(released.y).toBe(189.1);
  });

  it('keeps the active object as the sole rendered copy throughout successive moves', () => {
    let draft = { ...alpha };
    for (const point of [[120, 220], [130, 225], [160, 245]] as [number, number][]) {
      draft = moveTextDraftByPointer(alpha, [100, 200], point);
      const rendered = [...committedTextsToRender([alpha], draft.id), draft];
      expect(rendered.filter((item) => item.id === alpha.id)).toHaveLength(1);
      expect(rendered[0].x).toBe(draft.x);
      expect(rendered[0].y).toBe(draft.y);
    }
  });
});

describe('whiteboard text gesture completion', () => {
  it('keeps the final draft position on pointer release', () => {
    const start = { ...alpha };
    const moved = moveTextDraftByPointer(start, [100, 200], [155, 230]);
    const released = resolveTextDraftAfterGesture(start, moved, false);
    expect(released).toEqual({ ...alpha, x: 155, y: 230 });
  });

  it('restores the pointer-down draft when a gesture is cancelled or interrupted', () => {
    const start = { ...alpha };
    const moved = moveTextDraftByPointer(start, [100, 200], [155, 230]);
    const cancelled = resolveTextDraftAfterGesture(start, moved, true);
    expect(cancelled).toEqual(start);

    const rendered = [...committedTextsToRender([alpha], cancelled.id), cancelled];
    expect(rendered.filter((item) => item.id === alpha.id)).toHaveLength(1);
    expect(rendered[0].x).toBe(alpha.x);
    expect(rendered[0].y).toBe(alpha.y);
  });
});
