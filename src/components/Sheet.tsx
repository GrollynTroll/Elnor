import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCheck, Hourglass } from 'lucide-react';
import { completeTest } from '../db';
import { useSheet } from '../hooks';
import { goHome } from '../nav';
import { plural } from '../model';
import { QuestionRow } from './QuestionRow';
import { NoteEditor } from './NoteEditor';
import { DrawingEditor } from './DrawingEditor';
import { FolderDialog } from './FolderDialog';
import { ConfirmDialog, OverflowMenu } from './Dialog';
import { formatClock, formatTimeLimit, isHourglassExpired } from '../hourglass';
import { toast } from '../toast';

type Filter = 'all' | 'unanswered' | 'notes';
type Editor = { kind: 'note' | 'draw'; q: number } | null;

interface SheetProps {
  folderId: string;
  groupByFives: boolean;
  /** Called once the test is saved as completed; the parent then shows the results. */
  onCompleted: () => void;
}

export function Sheet({ folderId, groupByFives, onCompleted }: SheetProps) {
  const { state, reload, flush, selectAnswer, saveNote, deleteNote, saveDrawing, deleteDrawing, setHourglassEnd } = useSheet(folderId);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [editor, setEditor] = useState<Editor>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const [setup, setSetup] = useState<'edit' | 'rename' | null>(null);
  const [renderCount, setRenderCount] = useState(40);
  const loadMoreRef = useRef<HTMLLIElement>(null);
  const [now, setNow] = useState(Date.now);
  const wasLocked = useRef(false);

  const openNote = useCallback((q: number) => setEditor({ kind: 'note', q }), []);
  const openDraw = useCallback((q: number) => setEditor({ kind: 'draw', q }), []);
  const toggle = useCallback(
    (q: number) =>
      setExpanded((prev) => {
        const next = new Set(prev);
        if (!next.delete(q)) next.add(q);
        return next;
      }),
    [],
  );
  const closeEditor = useCallback(() => setEditor(null), []);

  const data = state.status === 'ready' ? state.data : null;
  const timeLimit = data?.folder.timeLimitSeconds ?? null;
  const hourglassEnd = data?.folder.hourglassEndsAt ?? null;
  const timerRunning = !!timeLimit && !!hourglassEnd && hourglassEnd > now;
  const timerExpired = !!timeLimit && isHourglassExpired(hourglassEnd, now);
  const timerDisplay = timerRunning ? Math.ceil((hourglassEnd! - now) / 1000) : timerExpired ? 0 : (timeLimit ?? 0);

  useEffect(() => {
    setNow(Date.now());
    if (!timeLimit || !hourglassEnd) return;
    const timer = window.setInterval(() => {
      const timestamp = Date.now();
      setNow(timestamp);
      if (timestamp >= hourglassEnd) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [timeLimit, hourglassEnd]);

  useEffect(() => {
    if (timerExpired && !wasLocked.current) toast('The sand ran out');
    wasLocked.current = timerExpired;
  }, [timerExpired]);

  const turnHourglass = async () => {
    if (!timeLimit || timerRunning) return;
    const saved = await setHourglassEnd(Date.now() + timeLimit * 1000);
    if (saved) {
      setNow(Date.now());
      toast(hourglassEnd ? 'The hourglass is turned' : 'The sand begins to fall');
    }
  };

  const complete = async () => {
    if (completing) return;
    setConfirmComplete(false);
    setCompleting(true);
    try {
      await flush(); // every answer tap is in storage before the snapshot is taken
      const submission = await completeTest(folderId);
      if (!submission) throw new Error('missing');
      onCompleted();
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Answers could not be saved')) {
        toast('Some answers could not be saved. Tap the affected selected answers to retry, then complete again.');
      } else {
        toast('Could not complete the test. Nothing was changed.');
      }
      setCompleting(false);
    }
  };

  const counts = useMemo(() => {
    if (!data) return { answered: 0, unanswered: 0, withNotes: 0 };
    const answered = Object.keys(data.answers).length;
    const withNotes = new Set([...Object.keys(data.notes), ...Object.keys(data.drawings)]).size;
    return { answered, unanswered: data.folder.questionCount - answered, withNotes };
  }, [data]);

  const visible = useMemo(() => {
    if (!data) return [];
    const all = Array.from({ length: data.folder.questionCount }, (_, i) => i + 1);
    if (filter === 'unanswered') return all.filter((q) => data.answers[q] === undefined);
    if (filter === 'notes') return all.filter((q) => data.notes[q] || data.drawings[q]);
    return all;
  }, [data, filter]);

  // Mount the first screenful immediately, then append more rows before the user
  // reaches the end. This avoids creating thousands of answer controls in one frame.
  useEffect(() => {
    setRenderCount(40);
  }, [folderId, filter]);

  useEffect(() => {
    if (state.status !== 'ready' || renderCount >= visible.length) return;
    const target = loadMoreRef.current;
    if (!target) return;
    if (!('IntersectionObserver' in window)) {
      setRenderCount(visible.length);
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setRenderCount((current) => Math.min(current + 40, visible.length));
      }
    }, { rootMargin: '900px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [state.status, renderCount, visible.length]);

  const renderedQuestions = visible.slice(0, renderCount);

  if (state.status === 'loading') {
    return (
      <main className="page-root" aria-busy="true">
        <header className="bar">
          <button className="icon-btn" aria-label="Back" onClick={goHome}>
            <ArrowLeft size={22} />
          </button>
          <div className="bar-title" aria-hidden="true">
            <span className="question-skeleton-shape question-skeleton-title" />
            <span className="question-skeleton-shape question-skeleton-subtitle" />
          </div>
        </header>
        <div className="question-skeleton-list" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="question-skeleton-card" key={index}>
              <div className="question-skeleton-head">
                <span className="question-skeleton-shape question-skeleton-number" />
                <span className="question-skeleton-shape question-skeleton-label" />
                <span className="question-skeleton-shape question-skeleton-action" />
                <span className="question-skeleton-shape question-skeleton-action" />
              </div>
              <div className="question-skeleton-choices">
                {Array.from({ length: 4 }, (_, option) => (
                  <span className="question-skeleton-shape question-skeleton-choice" key={option} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </main>
    );
  }

  if (state.status === 'missing' || state.status === 'error') {
    return (
      <main className="page-root">
        <header className="bar">
          <button className="icon-btn" aria-label="Back" onClick={goHome}>
            <ArrowLeft size={22} />
          </button>
        </header>
        <div className="empty">
          <h2>{state.status === 'missing' ? 'This tome no longer exists' : 'Couldn’t open this tome'}</h2>
          <p>{state.status === 'missing' ? 'It may have been deleted.' : state.message}</p>
          <button className="btn filled" onClick={state.status === 'missing' ? goHome : () => void reload()}>
            {state.status === 'missing' ? 'Back to library' : 'Try again'}
          </button>
        </div>
      </main>
    );
  }

  const { folder } = state.data;
  const pct = folder.questionCount ? (counts.answered / folder.questionCount) * 100 : 0;

  return (
    <main className="page-root">
      <header className="bar sticky">
        <button className="icon-btn" aria-label="Back to library" onClick={goHome}>
          <ArrowLeft size={22} />
        </button>
        <div className="bar-title">
          <span className="bar-main">{folder.name}</span>
          <span className="bar-sub">
            {counts.answered} / {folder.questionCount} answered
          </span>
        </div>
        {timeLimit !== null && timeLimit > 0 && (
          <button
            type="button"
            className={'clock' + (timerRunning ? ' run' : '') + (timerRunning && timerDisplay <= 60 ? ' low' : '') + (timerExpired ? ' end' : '')}
            aria-label={timerRunning ? 'Hourglass running, ' + formatClock(timerDisplay) + ' left' : timerExpired ? 'Hourglass empty. Tap to turn it again.' : 'Start the ' + formatTimeLimit(timeLimit) + ' hourglass'}
            onClick={() => void turnHourglass()}
          >
            <Hourglass size={16} />
            <span>{formatClock(timerDisplay)}</span>
          </button>
        )}
        <OverflowMenu
          label="Tome options"
          items={[
            { label: 'Rename', onSelect: () => setSetup('rename') },
            { label: 'Edit setup', onSelect: () => setSetup('edit') },
          ]}
        />
        <div className="progress bar-progress" role="progressbar" aria-valuemin={0} aria-valuemax={folder.questionCount} aria-valuenow={counts.answered} aria-label="Answered questions">
          <span style={{ width: `${pct}%` }} />
        </div>
      </header>

      <div className="filters" role="tablist" aria-label="Filter questions">
        {(
          [
            ['all', 'All', folder.questionCount],
            ['unanswered', 'Unanswered', counts.unanswered],
            ['notes', 'With notes', counts.withNotes],
          ] as const
        ).map(([id, label, n]) => (
          <button key={id} role="tab" aria-selected={filter === id} className={`chip ${filter === id ? 'on' : ''}`} onClick={() => { if (filter !== id) setRenderCount(40); setFilter(id); }}>
            {label} <span className="n">{n}</span>
          </button>
        ))}
      </div>

      {timerExpired && (
        <div className="lockbar" role="status">
          <span>The sand ran out. Answers are locked.</span>
          <button className="btn filled" type="button" onClick={() => void turnHourglass()}>Turn it</button>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="empty small">
          <h2>{filter === 'unanswered' ? 'Everything is answered' : 'No notes or drawings yet'}</h2>
          <p>{filter === 'unanswered' ? `All ${plural(folder.questionCount, 'question')} have an answer.` : 'Use the note or pen button on any question to add one.'}</p>
        </div>
      ) : (
        <ol id="tome-question-list" className={'rows' + (groupByFives ? ' group-fives' : '')}>
          {renderedQuestions.map((q) => (
            <QuestionRow
              key={q}
              q={q}
              optionCount={folder.optionCount}
              answer={state.data.answers[q]}
              note={state.data.notes[q]}
              drawing={state.data.drawings[q]}
              expanded={expanded.has(q)}
              answersLocked={timerExpired || completing}
              actionsLocked={completing}
              onSelect={selectAnswer}
              onNote={openNote}
              onDraw={openDraw}
              onToggle={toggle}
            />
          ))}
          {renderCount < visible.length && (
            <li ref={loadMoreRef} className="rows-load-sentinel" aria-hidden="true" />
          )}
        </ol>
      )}

      <section className="complete-dock" aria-label="Finish the test">
        <p className="complete-note">
          {counts.unanswered === 0
            ? `All ${plural(folder.questionCount, 'question')} answered.`
            : `${counts.answered} of ${folder.questionCount} answered · ${plural(counts.unanswered, 'question')} left blank.`}
        </p>
        <button className="btn filled complete-btn" type="button" disabled={completing} onClick={() => (counts.unanswered > 0 ? setConfirmComplete(true) : void complete())}>
          <CheckCheck size={20} aria-hidden="true" />
          {completing ? 'Saving…' : 'Complete test'}
        </button>
      </section>

      {confirmComplete && (
        <ConfirmDialog
          title="Complete this test?"
          message={`${plural(counts.unanswered, 'question')} ${counts.unanswered === 1 ? 'has' : 'have'} no answer. Once completed, your answers, notes and drawings are saved exactly as they are and can’t be changed. You can then mark the correct answers in the results.`}
          confirmLabel="Complete"
          cancelLabel="Keep going"
          onCancel={() => setConfirmComplete(false)}
          onConfirm={() => void complete()}
        />
      )}

      {editor?.kind === 'note' && (
        <NoteEditor
          key={`n${editor.q}`}
          q={editor.q}
          initial={state.data.notes[editor.q]?.text ?? null}
          onSave={(t) => saveNote(editor.q, t)}
          onDelete={() => deleteNote(editor.q)}
          onClose={closeEditor}
        />
      )}
      {editor?.kind === 'draw' && (
        <DrawingEditor
          key={`d${editor.q}`}
          q={editor.q}
          initial={state.data.drawings[editor.q]?.data ?? null}
          onSave={(d) => saveDrawing(editor.q, d)}
          onDelete={() => deleteDrawing(editor.q)}
          onClose={closeEditor}
        />
      )}
      {setup && (
        <FolderDialog
          mode={setup}
          folder={folder}
          onClose={() => setSetup(null)}
          onDone={() => {
            setSetup(null);
            void reload();
          }}
        />
      )}
    </main>
  );
}
