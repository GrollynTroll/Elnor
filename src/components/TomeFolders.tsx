import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BookMarked, Check, FolderPlus, Library } from 'lucide-react';
import { createTomeFolder, deleteTomeFolder, moveTome, renameTomeFolder } from '../db';
import { MAX_TOME_FOLDER_NAME, plural, tomeFolderNameError, type Folder, type TomeFolder } from '../model';
import { toast } from '../toast';
import { Dialog, OverflowMenu } from './Dialog';

/** Pseudo folder ids used by the selector: every tome, and the default (unfiled) location. */
export const VIEW_ALL = 'all';
export const VIEW_LIBRARY = 'library';

/* ------------------------------ selector ------------------------------ */

interface BarProps {
  folders: TomeFolder[];
  counts: Record<string, number>;
  view: string;
  onSelect: (view: string) => void;
  onCreate: () => void;
  onRename: (folder: TomeFolder) => void;
  onDelete: (folder: TomeFolder) => void;
}

/**
 * Horizontal folder selector for the library. The strip scrolls on its own, opts out of
 * the page-level edge drag (`data-horizontal-scroll`) and contains its overscroll, so
 * swiping folders never nudges the rest of the screen.
 */
export function TomeFolderBar({ folders, counts, view, onSelect, onCreate, onRename, onDelete }: BarProps) {
  const strip = useRef<HTMLDivElement>(null);
  const current = folders.find((f) => f.id === view) ?? null;

  // Centre the selected chip by scrolling the strip itself, never the page.
  useEffect(() => {
    const node = strip.current;
    const chip = node?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!node || !chip) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const left = Math.max(0, chip.offsetLeft - (node.clientWidth - chip.offsetWidth) / 2);
    node.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' });
  }, [view, folders.length]);

  const entries: { id: string; label: string; icon?: 'all' | 'library' }[] = [
    { id: VIEW_ALL, label: 'All', icon: 'all' },
    { id: VIEW_LIBRARY, label: 'Library', icon: 'library' },
    ...folders.map((f) => ({ id: f.id, label: f.name })),
  ];

  return (
    <nav className="shelf" aria-label="Tome folders">
      <div className="shelf-strip" ref={strip} role="tablist" aria-label="Choose a folder" data-horizontal-scroll>
        {entries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={view === entry.id}
            className={'chip shelf-chip' + (view === entry.id ? ' on' : '')}
            onClick={() => onSelect(entry.id)}
          >
            {entry.icon === 'all' && <BookMarked size={15} aria-hidden="true" />}
            {entry.icon === 'library' && <Library size={15} aria-hidden="true" />}
            <span className="shelf-name">{entry.label}</span>
            <span className="n">{counts[entry.id] ?? 0}</span>
          </button>
        ))}
        <button type="button" className="chip shelf-chip shelf-add" aria-label="New folder" onClick={onCreate}>
          <FolderPlus size={16} aria-hidden="true" />
          <span className="shelf-name">New</span>
        </button>
      </div>
      {current && (
        <OverflowMenu
          label={`Options for folder ${current.name}`}
          items={[
            { label: 'Rename folder', onSelect: () => onRename(current) },
            { label: 'Delete folder', danger: true, onSelect: () => onDelete(current) },
          ]}
        />
      )}
    </nav>
  );
}

/* --------------------------- create / rename -------------------------- */

interface NameDialogProps {
  mode: 'create' | 'rename';
  folder?: TomeFolder;
  existing: TomeFolder[];
  onClose: () => void;
  onDone: (folder: TomeFolder | null) => void;
}

export function TomeFolderNameDialog({ mode, folder, existing, onClose, onDone }: NameDialogProps) {
  const [name, setName] = useState(folder?.name ?? '');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const problem = tomeFolderNameError(name, existing, folder?.id);
  const unchanged = mode === 'rename' && name.trim() === folder?.name;

  const submit = async () => {
    if (problem || busy || unchanged) {
      setTouched(true);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'create') onDone(await createTomeFolder(name));
      else if (folder) {
        await renameTomeFolder(folder.id, name);
        onDone(null);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save the folder.');
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={mode === 'create' ? 'New folder' : 'Rename folder'}
      variant="sheet"
      onClose={onClose}
      actions={
        <>
          <button className="btn text" onClick={onClose}>
            Cancel
          </button>
          <button className="btn text accent" disabled={!!problem || busy || unchanged} onClick={() => void submit()}>
            {mode === 'create' ? 'Create' : 'Save'}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor={id}>Folder name</label>
        <input
          id={id}
          className="input"
          value={name}
          maxLength={MAX_TOME_FOLDER_NAME}
          autoFocus
          autoComplete="off"
          placeholder="e.g. Biology"
          aria-invalid={touched && !!problem}
          onChange={(e) => {
            setName(e.target.value);
            setTouched(true);
          }}
          onKeyDown={(e) => e.key === 'Enter' && void submit()}
        />
        {touched && problem && name.length > 0 && <p className="hint error">{problem}</p>}
        <p className="hint">Folders only organise your tomes. Nothing inside a tome changes.</p>
      </div>
    </Dialog>
  );
}

/* ------------------------------ choose one ---------------------------- */

interface PickProps {
  label: string;
  folders: TomeFolder[];
  value: string | null;
  onChange: (id: string | null) => void;
}

/** Radio list of the Library plus every folder. */
function FolderPick({ label, folders, value, onChange }: PickProps) {
  const options = [{ id: null as string | null, name: 'Library' }, ...folders];
  return (
    <div className="pick" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id ?? 'library'}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={'pick-option' + (value === o.id ? ' on' : '')}
          onClick={() => onChange(o.id)}
        >
          <span className="pick-name">{o.name}</span>
          {value === o.id && <Check size={18} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------- move tome ---------------------------- */

interface MoveProps {
  tome: Folder;
  current: string | null;
  /** Preselected destination, e.g. a folder that was just created from this dialog. */
  initial?: string;
  folders: TomeFolder[];
  onClose: () => void;
  onDone: () => void;
  onNewFolder: () => void;
}

export function MoveTomeDialog({ tome, current, initial, folders, onClose, onDone, onNewFolder }: MoveProps) {
  const [target, setTarget] = useState<string | null>(initial ?? current);
  const [busy, setBusy] = useState(false);

  const move = async () => {
    if (busy || target === current) return;
    setBusy(true);
    try {
      await moveTome(tome.id, target);
      onDone();
    } catch {
      toast('Could not move the tome.');
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Move to folder"
      variant="sheet"
      onClose={onClose}
      actions={
        <>
          <button className="btn text" onClick={onClose}>
            Cancel
          </button>
          <button className="btn text accent" disabled={busy || target === current} onClick={() => void move()}>
            Move
          </button>
        </>
      }
    >
      <p className="dialog-text pick-intro">Where should “{tome.name}” live?</p>
      <FolderPick label="Destination folder" folders={folders} value={target} onChange={setTarget} />
      <button type="button" className="pick-new" onClick={onNewFolder}>
        <FolderPlus size={18} aria-hidden="true" /> New folder
      </button>
    </Dialog>
  );
}

/* ------------------------------ delete folder ------------------------- */

interface DeleteProps {
  folder: TomeFolder;
  tomeCount: number;
  folders: TomeFolder[];
  onClose: () => void;
  onDone: (movedTo: string | null) => void;
}

/** Deleting a folder never deletes tomes: they move to the Library or to another folder. */
export function DeleteTomeFolderDialog({ folder, tomeCount, folders, onClose, onDone }: DeleteProps) {
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const others = useMemo(() => folders.filter((f) => f.id !== folder.id), [folders, folder.id]);

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await deleteTomeFolder(folder.id, target);
      onDone(target);
    } catch {
      toast('Could not delete the folder.');
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={`Delete “${folder.name}”?`}
      variant={tomeCount > 0 ? 'sheet' : 'alert'}
      onClose={onClose}
      actions={
        <>
          <button className="btn text" onClick={onClose}>
            Cancel
          </button>
          <button className="btn text danger" disabled={busy} onClick={() => void remove()}>
            Delete folder
          </button>
        </>
      }
    >
      {tomeCount > 0 ? (
        <>
          <p className="dialog-text pick-intro">
            {plural(tomeCount, 'tome')} will be kept. Choose where {tomeCount === 1 ? 'it goes' : 'they go'}:
          </p>
          <FolderPick label="Move tomes to" folders={others} value={target} onChange={setTarget} />
        </>
      ) : (
        <p className="dialog-text">This folder is empty. Only the folder is removed.</p>
      )}
    </Dialog>
  );
}
