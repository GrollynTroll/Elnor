import { createRoot } from 'react-dom/client';
import App from './App';
import './nav'; // registers the system Back handler before the first render
import './styles.css';
import './drawing.css';
import './arcane-polish.css';
import './features.css';

// Keep the native long-press menu available for editable values and saved notes only.
const copyableTextSelector =
  'input, textarea, [contenteditable="true"], .note-text, .viewer-note, [data-selectable-text]';

document.addEventListener(
  'contextmenu',
  (event) => {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest(copyableTextSelector)) {
      event.preventDefault();
    }
  },
  { capture: true },
);

// No StrictMode on purpose: modals own browser-history entries, and dev-only
// double-mounting would push and pop them twice.
createRoot(document.getElementById('root')!).render(<App />);

// The Android shell pushes system-bar and keyboard insets as CSS variables. The first push can
// happen before this page exists, so ask for one now that the page is listening.
window.ElnoraNative?.requestInsets?.();
