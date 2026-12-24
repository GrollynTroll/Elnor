import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useKeepFocusedVisible, usePinToVisualViewport } from '../viewport';
import { createPortal } from 'react-dom';
import { EllipsisVertical } from 'lucide-react';
import { useBackToClose, useDismissLayer } from '../nav';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
  /** `sheet` slides up from the bottom (forms); `alert` is centred (confirmations). */
  variant?: 'sheet' | 'alert';
}

export function Dialog({ title, onClose, children, actions, variant = 'alert' }: DialogProps) {
  useBackToClose(onClose);
  const scrim = useRef<HTMLDivElement>(null);
  usePinToVisualViewport(scrim);
  useKeepFocusedVisible(scrim);
  return createPortal(
    <div ref={scrim} className={`scrim ${variant}`} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <h2 className="dialog-title">{title}</h2>
        <div className="dialog-body">{children}</div>
        <div className="dialog-actions">{actions}</div>
      </div>
    </div>,
    document.body,
  );
}

interface ConfirmProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel, cancelLabel = 'Cancel', danger, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Dialog
      title={title}
      onClose={onCancel}
      actions={
        <>
          <button className="btn text" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button className={`btn text ${danger ? 'danger' : 'accent'}`} onClick={onConfirm} autoFocus>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="dialog-text">{message}</p>
    </Dialog>
  );
}

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
}

/** Overflow menu anchored to its trigger; opens upwards when there is no room below. */
export function OverflowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useDismissLayer(!!pos, () => setPos(null));

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [pos]);

  const open = () => {
    const r = btn.current!.getBoundingClientRect();
    const needed = items.length * 44 + 16;
    const right = Math.max(8, window.innerWidth - r.right);
    if (window.innerHeight - r.bottom < needed) setPos({ bottom: window.innerHeight - r.top + 4, right });
    else setPos({ top: r.bottom + 4, right });
  };

  return (
    <>
      <button ref={btn} className="icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={!!pos} onClick={open}>
        <EllipsisVertical size={20} />
      </button>
      {pos &&
        createPortal(
          <div className="menu-scrim" onPointerDown={() => setPos(null)}>
            <div
              className="menu"
              role="menu"
              style={{ top: pos.top, bottom: pos.bottom, right: pos.right }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {items.map((it) => (
                <button
                  key={it.label}
                  role="menuitem"
                  className={`menu-item ${it.danger ? 'danger' : ''}`}
                  onClick={() => {
                    setPos(null);
                    it.onSelect();
                  }}
                >
                  {it.label}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
