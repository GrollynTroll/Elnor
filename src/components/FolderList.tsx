import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { BookOpen, Check, ClipboardCheck, Plus, RefreshCw, Settings2 } from 'lucide-react';
import { deleteFolder, type FolderWithStats } from '../db';
import { useFolders, useTomeFolders } from '../hooks';
import { effectiveTomeFolderId, letter, plural, TOME_EMBLEMS, type TomeFolder } from '../model';
import { openFolder, openSettings, openUpdates, useDismissLayer } from '../nav';
import { readLibraryView, saveLibraryView } from '../settings';
import { toast } from '../toast';
import { ConfirmDialog, OverflowMenu } from './Dialog';
import { FolderDialog } from './FolderDialog';
import { ForgeTome } from './ForgeTome';
import {
  DeleteTomeFolderDialog,
  MoveTomeDialog,
  TomeFolderBar,
  TomeFolderNameDialog,
  VIEW_ALL,
  VIEW_LIBRARY,
} from './TomeFolders';

let recentlyCreatedFolderId: string | null = null;

type Dialogs =
  | { kind: 'rename' | 'edit' | 'delete'; folder: FolderWithStats }
  | { kind: 'move'; folder: FolderWithStats; preselect?: string }
  | { kind: 'folder-new'; moveAfter?: FolderWithStats }
  | { kind: 'folder-rename' | 'folder-delete'; folder: TomeFolder }
  | null;

export function FolderList({ defaultOptionCount }: { defaultOptionCount: number }) {
  const { state, reload } = useFolders();
  const tomeFolders = useTomeFolders();
  const [view, setView] = useState(readLibraryView);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [forgeOpen, setForgeOpen] = useState(false);
  const [freshFolderId, setFreshFolderId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useDismissLayer(menuOpen, () => setMenuOpen(false));

  const folderIds = useMemo(() => tomeFolders.folders.map((f) => f.id), [tomeFolders.folders]);
  // A remembered folder that no longer exists quietly falls back to "All".
  const activeView =
    view === VIEW_ALL || view === VIEW_LIBRARY || folderIds.includes(view) || !tomeFolders.loaded ? view : VIEW_ALL;

  useEffect(() => {
    if (tomeFolders.loaded && activeView !== view) setView(activeView);
  }, [tomeFolders.loaded, activeView, view]);

  const chooseView = (next: string) => {
    setView(next);
    saveLibraryView(next);
  };

  const tomes = state.status === 'ready' ? state.folders : [];
  const placement = (f: FolderWithStats) => effectiveTomeFolderId(f, tomeFolders.folders);
  const counts = useMemo(() => {
    const result: Record<string, number> = { [VIEW_ALL]: tomes.length, [VIEW_LIBRARY]: 0 };
    for (const f of tomeFolders.folders) result[f.id] = 0;
    for (const t of tomes) {
      const where = effectiveTomeFolderId(t, tomeFolders.folders);
      result[where ?? VIEW_LIBRARY] += 1;
    }
    return result;
  }, [tomes, tomeFolders.folders]);

  const visible = useMemo(() => {
    if (activeView === VIEW_ALL) return tomes;
    const want = activeView === VIEW_LIBRARY ? null : activeView;
    return tomes.filter((t) => effectiveTomeFolderId(t, tomeFolders.folders) === want);
  }, [tomes, activeView, tomeFolders.folders]);

  const currentFolder = tomeFolders.folders.find((f) => f.id === activeView) ?? null;

  const closeForge = () => {
    setForgeOpen(false);
    if (recentlyCreatedFolderId) setFreshFolderId(recentlyCreatedFolderId);
  };

  const remove = async (f: FolderWithStats) => {
    setDialog(null);
    try {
      await deleteFolder(f.id);
    } catch {
      toast('Could not delete the tome.');
    }
    void reload();
  };

  const reloadAll = () => {
    void reload();
    void tomeFolders.reload();
  };

  const emptyTitle =
    activeView === VIEW_ALL ? 'No tomes yet' : activeView === VIEW_LIBRARY ? 'The Library is empty' : `“${currentFolder?.name ?? 'This folder'}” is empty`;

  return (
    <main className="page-root">
      <header className="bar home-bar">
        <div className="home-brand-lockup">
          <span className="home-brand-mark" data-elnora-brand-mark aria-hidden="true">
            <img src="/elnora-mark.svg" alt="" />
          </span>
          <div className="home-brand-copy">
            <h1 className="app-title">ELNORA</h1>
            <span className="home-sub">Your tome of tests</span>
          </div>
        </div>
      </header>

      {state.status === 'ready' && (
        <TomeFolderBar
          folders={tomeFolders.folders}
          counts={counts}
          view={activeView}
          onSelect={chooseView}
          onCreate={() => setDialog({ kind: 'folder-new' })}
          onRename={(folder) => setDialog({ kind: 'folder-rename', folder })}
          onDelete={(folder) => setDialog({ kind: 'folder-delete', folder })}
        />
      )}

      {state.status === 'loading' && (
        <div className="skeleton-list delayed" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton-row tall" />
          ))}
        </div>
      )}

      {state.status === 'error' && (
        <div className="empty">
          <h2>Storage isn’t available</h2>
          <p>{state.message}</p>
          <button className="btn filled" onClick={() => void reload()}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'ready' && visible.length === 0 && (
        <div className="empty">
          <h2>{emptyTitle}</h2>
          <p>
            {activeView === VIEW_ALL
              ? 'Create a tome, choose its emblem, and set the number of questions and answers.'
              : 'Create a tome here, or move one in from its menu.'}
          </p>
          <button className="btn filled" onClick={() => setForgeOpen(true)}>
            New tome
          </button>
        </div>
      )}

      {state.status === 'ready' && visible.length > 0 && (
        <ul className="folders">
          {visible.map((f, index) => {
            const complete = f.answered >= f.questionCount;
            const finished = !!f.completedAt;
            return (
              <li
                key={f.id}
                className={`folder folder-enter ${f.id === freshFolderId ? 'is-fresh' : ''}`}
                style={{ '--folder-delay': `${Math.min(index, 8) * 65}ms` } as CSSProperties}
                onAnimationEnd={(event) => {
                  if (event.target === event.currentTarget && event.animationName === 'folder-glow') {
                    recentlyCreatedFolderId = null;
                    setFreshFolderId(null);
                  }
                }}
              >
                <button className="folder-main" onClick={() => openFolder(f.id)} aria-label={`Open ${f.name}`}>
                  <span className="folder-emblem" aria-hidden="true">
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d={(TOME_EMBLEMS[f.icon ?? 0] ?? TOME_EMBLEMS[0]).d} />
                    </svg>
                  </span>
                  <span className="folder-line">
                    <span className="folder-name">{f.name}</span>
                    {finished ? (
                      <span className="folder-count done">
                        <ClipboardCheck size={14} strokeWidth={2.5} aria-hidden="true" />
                        {f.reviewed} / {f.questionCount}
                      </span>
                    ) : (
                      <span className={`folder-count ${complete ? 'done' : ''}`}>
                        {complete && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
                        {f.answered} / {f.questionCount}
                      </span>
                    )}
                  </span>
                  <span className="folder-meta">
                    {plural(f.questionCount, 'question')} · A–{letter(f.optionCount - 1)}
                    {finished
                      ? ` · completed · ${f.reviewed >= f.questionCount ? 'fully reviewed' : `${f.questionCount - f.reviewed} to review`}`
                      : f.timeLimitSeconds
                        ? ` · ${f.hourglassEndsAt && f.hourglassEndsAt > Date.now() ? 'sand running' : f.hourglassEndsAt ? 'sand empty' : '⏳ ' + Math.round(f.timeLimitSeconds / 60) + ' min'}`
                        : ''}
                    {!finished && f.questionCount - f.answered > 0 && ` · ${f.questionCount - f.answered} unanswered`}
                    {activeView === VIEW_ALL && placement(f) && ` · ${tomeFolders.folders.find((t) => t.id === placement(f))?.name}`}
                  </span>
                  <span className="progress" aria-hidden="true">
                    <span style={{ width: `${((finished ? f.reviewed : f.answered) / f.questionCount) * 100}%` }} />
                  </span>
                </button>
                <OverflowMenu
                  label={`Options for ${f.name}`}
                  items={[
                    { label: 'Rename', onSelect: () => setDialog({ kind: 'rename', folder: f }) },
                    ...(finished ? [] : [{ label: 'Edit setup', onSelect: () => setDialog({ kind: 'edit', folder: f }) }]),
                    { label: 'Move to folder', onSelect: () => setDialog({ kind: 'move', folder: f }) },
                    { label: 'Delete', danger: true, onSelect: () => setDialog({ kind: 'delete', folder: f }) },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}

      {state.status === 'ready' && (
        <>
          {menuOpen && (
            <button className="fab-menu-scrim" type="button" aria-label="Close floating menu" onClick={() => setMenuOpen(false)} />
          )}
          <div className={'fab-menu' + (menuOpen ? ' open' : '')} role="menu" aria-label="Main menu" aria-hidden={!menuOpen}>
            <button className="fab-menu-item" type="button" role="menuitem" tabIndex={menuOpen ? 0 : -1} onClick={() => { setMenuOpen(false); openUpdates(); }}>
              <span className="fab-menu-label">Update checker</span><span className="fab-menu-icon"><RefreshCw size={21} /></span>
            </button>
            <button className="fab-menu-item" type="button" role="menuitem" tabIndex={menuOpen ? 0 : -1} onClick={() => { setMenuOpen(false); openSettings(); }}>
              <span className="fab-menu-label">Settings</span><span className="fab-menu-icon"><Settings2 size={21} /></span>
            </button>
            <button className="fab-menu-item" type="button" role="menuitem" tabIndex={menuOpen ? 0 : -1} onClick={() => { setMenuOpen(false); setForgeOpen(true); }}>
              <span className="fab-menu-label">Create a tome</span><span className="fab-menu-icon"><BookOpen size={21} /></span>
            </button>
          </div>
          <button className={'fab' + (menuOpen ? ' menu-open' : '')} aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen((open) => !open)}>
            <Plus size={26} />
          </button>
        </>
      )}

      {forgeOpen && (
        <ForgeTome
          defaultOptionCount={defaultOptionCount}
          tomeFolders={tomeFolders.folders}
          defaultTomeFolderId={currentFolder?.id ?? null}
          onTomeFolderCreated={() => void tomeFolders.reload()}
          onClose={() => { setMenuOpen(false); closeForge(); }}
          onCreated={(created) => {
            recentlyCreatedFolderId = created.id;
            // Show the new tome: jump to its folder unless the library is showing everything.
            if (activeView !== VIEW_ALL) chooseView(created.tomeFolderId ?? VIEW_LIBRARY);
            void reload();
          }}
        />
      )}

      {(dialog?.kind === 'rename' || dialog?.kind === 'edit') && (
        <FolderDialog
          mode={dialog.kind}
          folder={dialog.folder}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            void reload();
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete “${dialog.folder.name}”?`}
          message={`This removes its ${plural(dialog.folder.questionCount, 'question')}, ${plural(dialog.folder.answered, 'answer')}${dialog.folder.noted ? ` and ${plural(dialog.folder.noted, 'note or drawing', 'notes and drawings')}` : ''}${dialog.folder.completedAt ? ' and its test results' : ''}. This can’t be undone.`}
          confirmLabel="Delete"
          danger
          onCancel={() => setDialog(null)}
          onConfirm={() => void remove(dialog.folder)}
        />
      )}
      {dialog?.kind === 'move' && (
        <MoveTomeDialog
          tome={dialog.folder}
          current={placement(dialog.folder)}
          initial={dialog.preselect}
          folders={tomeFolders.folders}
          onClose={() => setDialog(null)}
          onNewFolder={() => setDialog({ kind: 'folder-new', moveAfter: dialog.folder })}
          onDone={() => {
            setDialog(null);
            reloadAll();
          }}
        />
      )}
      {dialog?.kind === 'folder-new' && (
        <TomeFolderNameDialog
          mode="create"
          existing={tomeFolders.folders}
          onClose={() => setDialog(null)}
          onDone={(created) => {
            const pending = dialog.moveAfter;
            setDialog(pending && created ? { kind: 'move', folder: pending, preselect: created.id } : null);
            void tomeFolders.reload();
            // Creating a folder from the Move dialog keeps the library view where it was.
            if (created && !pending) chooseView(created.id);
          }}
        />
      )}
      {dialog?.kind === 'folder-rename' && (
        <TomeFolderNameDialog
          mode="rename"
          folder={dialog.folder}
          existing={tomeFolders.folders}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            void tomeFolders.reload();
          }}
        />
      )}
      {dialog?.kind === 'folder-delete' && (
        <DeleteTomeFolderDialog
          folder={dialog.folder}
          tomeCount={counts[dialog.folder.id] ?? 0}
          folders={tomeFolders.folders}
          onClose={() => setDialog(null)}
          onDone={(movedTo) => {
            setDialog(null);
            chooseView(movedTo ?? VIEW_LIBRARY);
            reloadAll();
          }}
        />
      )}
    </main>
  );
}
