export interface TextSessionState<T> {
  draft: T | null;
  keyboardVisible: boolean;
  /** True only while the bottom text-entry input itself owns DOM focus. */
  inputFocused: boolean;
}

export type TextSessionAction<T> =
  | { type: 'set-draft'; draft: T | null }
  | { type: 'keyboard-visibility'; visible: boolean }
  | { type: 'input-focus'; focused: boolean };

export function createTextSessionState<T>(): TextSessionState<T> {
  return { draft: null, keyboardVisible: false, inputFocused: false };
}

/**
 * Draft selection, DOM input focus, and Android IME visibility are independent.
 * Selecting/moving a canvas object only changes the draft. The input-focus
 * action is dispatched by the bottom input's native focus/blur events.
 */
export function reduceTextSession<T>(
  state: TextSessionState<T>,
  action: TextSessionAction<T>,
): TextSessionState<T> {
  switch (action.type) {
    case 'set-draft': {
      const inputFocused = action.draft === null ? false : state.inputFocused;
      if (state.draft === action.draft && state.inputFocused === inputFocused) return state;
      return { ...state, draft: action.draft, inputFocused };
    }
    case 'keyboard-visibility':
      return state.keyboardVisible === action.visible
        ? state
        : { ...state, keyboardVisible: action.visible };
    case 'input-focus':
      return state.inputFocused === action.focused
        ? state
        : { ...state, inputFocused: action.focused };
  }
}
