/**
 * The active draft is the only rendered representation of an object being
 * manipulated. Hide its persisted counterpart until the draft is committed.
 */
export function committedTextsToRender<T extends { id: string }>(
  committed: T[],
  activeDraftId: string | null,
): T[] {
  if (!activeDraftId) return committed;
  return committed.filter((item) => item.id !== activeDraftId);
}

/** Calculate movement from the pointer-down origin to avoid cumulative drift. */
export function moveTextDraftByPointer<T extends { x: number; y: number }>(
  draft: T,
  start: [number, number],
  current: [number, number],
): T {
  const dx = current[0] - start[0];
  const dy = current[1] - start[1];
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    ...draft,
    x: round(draft.x + dx),
    y: round(draft.y + dy),
  };
}

/** Keep the last draft on pointer-up; revert to the pointer-down snapshot on cancel. */
export function resolveTextDraftAfterGesture<T>(
  gestureStart: T,
  current: T,
  cancelled: boolean,
): T {
  return cancelled ? gestureStart : current;
}
