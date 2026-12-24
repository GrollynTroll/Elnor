import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2, X } from 'lucide-react';
import { useBackToClose } from '../nav';
import { usePinToVisualViewport } from '../viewport';
import { ConfirmDialog } from './Dialog';

interface Props {
  q: number;
  initial: string | null;
  onSave: (text: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

export function NoteEditor({ q, initial, onSave, onDelete, onClose }: Props) {
  const [text, setText] = useState(initial ?? '');
  const [confirm, setConfirm] = useState<null | 'discard' | 'delete'>(null);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  usePinToVisualViewport(screen);

  const trimmed = text.trim();
  const dirty = trimmed !== (initial ?? '').trim();

  const requestClose = useCallback((): false | void => {
    if (dirty && !busy) {
      setConfirm('discard');
      return false;
    }
    onClose();
  }, [dirty, busy, onClose]);
  useBackToClose(requestClose);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const save = async () => {
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onSave(trimmed);
      onClose();
    } catch {
      setBusy(false);
    }
  };

  const remove = async () => {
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
    <div ref={screen} className="screen note-screen" role="dialog" aria-modal="true" aria-label={`Note for question ${q}`}>
      <header className="bar">
        <button className="icon-btn" aria-label="Close note" onClick={() => void requestClose()}>
          <X size={22} />
        </button>
        <div className="bar-title">
          <span className="bar-main">Question {q}</span>
          <span className="bar-sub">Note</span>
        </div>
        {initial !== null && (
          <button className="icon-btn" aria-label="Delete note" onClick={() => setConfirm('delete')}>
            <Trash2 size={20} />
          </button>
        )}
        <button className="btn filled" disabled={!trimmed || !dirty || busy} onClick={save}>
          Save
        </button>
      </header>
      <textarea
        ref={area}
        className="note-area"
        value={text}
        placeholder="Explanation, formula, reminder, correction…"
        onChange={(e) => setText(e.target.value)}
        spellCheck
        aria-label="Note text"
      />
      {confirm === 'discard' && (
        <ConfirmDialog title="Discard changes?" message="Your changes to this note haven't been saved." confirmLabel="Discard" cancelLabel="Keep editing" danger onCancel={() => setConfirm(null)} onConfirm={onClose} />
      )}
      {confirm === 'delete' && (
        <ConfirmDialog title="Delete note?" message={`The note for question ${q} will be removed.`} confirmLabel="Delete" danger onCancel={() => setConfirm(null)} onConfirm={remove} />
      )}
    </div>,
    document.body,
  );
}
