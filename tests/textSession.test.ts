import { describe, expect, it } from 'vitest';
import {
  createTextSessionState,
  reduceTextSession,
} from '../src/textSession';

interface Draft {
  id: string | null;
  text: string;
  x: number;
  y: number;
  size: number;
}

describe('whiteboard text selection and input focus', () => {
  it('does not focus the bottom input when creating or selecting text drafts', () => {
    const first: Draft = { id: null, text: '', x: 120, y: 240, size: 48 };
    const savedA: Draft = { id: 'text-a', text: 'Alpha', x: 20, y: 60, size: 48 };
    const savedB: Draft = { id: 'text-b', text: 'Beta', x: 80, y: 120, size: 48 };

    let state = createTextSessionState<Draft>();
    for (const draft of [first, savedA, savedB, savedA]) {
      state = reduceTextSession(state, { type: 'set-draft', draft });
      expect(state.draft).toBe(draft);
      expect(state.inputFocused).toBe(false);
      expect(state.keyboardVisible).toBe(false);
    }
  });

  it('keeps draft selection, input focus, and Android IME visibility independent', () => {
    const draft: Draft = { id: 'existing-text-id', text: 'edited', x: 30, y: 60, size: 52 };
    let state = reduceTextSession(createTextSessionState<Draft>(), { type: 'set-draft', draft });

    for (const visible of [true, false, true, false]) {
      state = reduceTextSession(state, { type: 'keyboard-visibility', visible });
      expect(state.draft).toBe(draft);
      expect(state.inputFocused).toBe(false);
      expect(state.keyboardVisible).toBe(visible);
    }
  });

  it('marks focus only when the bottom input emits its native focus event', () => {
    const draft: Draft = { id: null, text: 'working text', x: 120, y: 240, size: 48 };
    let state = reduceTextSession(createTextSessionState<Draft>(), { type: 'set-draft', draft });

    // DrawingEditor dispatches this action only from the input's onFocus handler.
    state = reduceTextSession(state, { type: 'input-focus', focused: true });
    expect(state.inputFocused).toBe(true);
    expect(state.draft).toBe(draft);

    state = reduceTextSession(state, { type: 'input-focus', focused: false });
    expect(state.inputFocused).toBe(false);
    expect(state.draft).toBe(draft);
  });

  it('does not create an edit session when only keyboard visibility changes', () => {
    let state = createTextSessionState<Draft>();
    state = reduceTextSession(state, { type: 'keyboard-visibility', visible: true });
    state = reduceTextSession(state, { type: 'keyboard-visibility', visible: false });
    expect(state.draft).toBeNull();
    expect(state.keyboardVisible).toBe(false);
    expect(state.inputFocused).toBe(false);
  });

  it('does not treat hiding the IME as a blur event', () => {
    const draft: Draft = { id: 'text-1', text: 'keep editing', x: 1, y: 2, size: 48 };
    let state = reduceTextSession(createTextSessionState<Draft>(), { type: 'set-draft', draft });
    state = reduceTextSession(state, { type: 'input-focus', focused: true });
    state = reduceTextSession(state, { type: 'keyboard-visibility', visible: false });

    expect(state.draft).toBe(draft);
    expect(state.inputFocused).toBe(true);
    expect(state.keyboardVisible).toBe(false);
  });
});
