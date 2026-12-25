import { memo, useCallback, useMemo, useState, type CSSProperties } from 'react';
import { ArrowLeft, Check, CircleDashed, FileText, Lock, Minus, PencilLine, Unlock, X } from 'lucide-react';
import { useResults } from '../hooks';
import { goHome } from '../nav';
import { letter, letters, plural, reviewState, type DrawingData, type ReviewState } from '../model';
import { ConfirmDialog, Dialog } from './Dialog';
import { DrawingEditor } from './DrawingEditor';
import { DrawingPreview } from './DrawingPreview';
import { NoteEditor } from './NoteEditor';
import { NoteText } from './QuestionRow';

type Filter = 'all' | 'todo' | 'missed' | 'notes';
type Editor = { kind: 'note' | 'draw'; q: number } | null;

const STATE_LABEL: Record<ReviewState, string> = {
  pending: 'To review',
  right: 'Correct',
  wrong: 'Missed',
  unanswered: 'Blank',
};

const STATE_ICON: Record<ReviewState, typeof Check> = {
  pending: CircleDashed,
  right: Check,
  wrong: X,
  unanswered: Minus,
};

/**
 * Review screen for a completed test. It shows the frozen submission and lets the person
 * mark the correct answer and add study notes or drawings. The submitted answers,
 * notes and drawings stay frozen; review edits are stored separately.
 */
export function Results({ folderId }: { folderId: string }) {
  const { state, reload, selectCorrect, saveReviewNote, deleteReviewNote, saveReviewDrawing, deleteReviewDrawing, setReviewLock } = useResults(folderId);
  const [filter, setFilter] = useState<Filter>('all');
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const [editor, setEditor] = useState<Editor>(null);
  const [askUnlock, setAskUnlock] = useState(false);
  const [viewQ, setViewQ] = useState<number | null>(null);

  const toggle = useCallback(
    (q: number) =>
      setExpanded((prev) => {
        const next = new Set(prev);
        if (!next.delete(q)) next.add(q);
        return next;
      }),
    [],
  );
  const openNote = useCallback((q: number) => setEditor({ kind: 'note', q }), []);
  const openDraw = useCallback((q: number) => setEditor({ kind: 'draw', q }), []);
  const closeEditor = useCallback(() => setEditor(null), []);

  const data = state.status === 'ready' && state.data.submission ? state.data : null;
  const submission = data?.submission ?? null;
  const reviews = data?.reviews;

  const rows = useMemo(() => {
    if (!submission || !reviews) return [];
    return Array.from({ length: submission.questionCount }, (_, i) => {
      const q = i + 1;
      const answer = submission.answers[q];
      const review = reviews[q];
      const correct = review?.correct;
      const note = review && Object.prototype.hasOwnProperty.call(review, 'note')
        ? review.note ?? undefined
        : submission.notes[q]?.text;
      const drawing = review && Object.prototype.hasOwnProperty.call(review, 'drawing')
        ? review.drawing ?? undefined
        : submission.drawings[q];
      return { q, answer, correct, note, drawing, state: reviewState(answer, correct), hasExtras: !!note || !!drawing };
    });
  }, [submission, reviews]);

  const stats = useMemo(() => {
    const result = { reviewed: 0, right: 0, wrong: 0, blank: 0, todo: 0, withExtras: 0, firstTodo: null as number | null };
    for (const row of rows) {
      if (row.hasExtras) result.withExtras++;
      if (row.state === 'pending') {
        result.todo++;
        result.firstTodo ??= row.q;
        continue;
      }
      result.reviewed++;
      if (row.state === 'right') result.right++;
      else if (row.state === 'wrong') result.wrong++;
      else result.blank++;
    }
    return result;
  }, [rows]);

  const visible = useMemo(() => {
    if (filter === 'todo') return rows.filter((r) => r.state === 'pending');
    if (filter === 'missed') return rows.filter((r) => r.state === 'wrong' || r.state === 'unanswered');
    if (filter === 'notes') return rows.filter((r) => r.hasExtras);
    return rows;
  }, [rows, filter]);

  const jumpToNext = () => {
    if (stats.firstTodo === null) return;
    // Make sure the question is in the list, then bring it to the middle of the screen.
    setFilter('all');
    window.requestAnimationFrame(() => {
      // Off-screen cards only have an estimated height. Render them all for two frames so
      // the browser remembers the real sizes, otherwise a long jump lands in the wrong place.
      const list = document.querySelector('.rcards');
      list?.classList.add('measure');
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        list?.classList.remove('measure');
        const target = document.querySelector<HTMLElement>(`[data-rq="${stats.firstTodo}"]`);
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        target?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
      }));
    });
  };

  if (state.status === 'loading') {
    return (
      <main className="page-root results-screen">
        <header className="bar">
          <button className="icon-btn" aria-label="Back to library" onClick={goHome}>
            <ArrowLeft size={22} />
          </button>
        </header>
        <div className="skeleton-list" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skeleton-row tall" />
          ))}
        </div>
      </main>
    );
  }

  if (state.status !== 'ready' || !data || !submission) {
    const missing = state.status === 'missing';
    return (
      <main className="page-root results-screen">
        <header className="bar">
          <button className="icon-btn" aria-label="Back to library" onClick={goHome}>
            <ArrowLeft size={22} />
          </button>
        </header>
        <div className="empty">
          <h2>{missing ? 'This tome no longer exists' : 'Couldn’t open the results'}</h2>
          <p>{state.status === 'error' ? state.message : missing ? 'It may have been deleted.' : 'This test has not been completed yet.'}</p>
          <button className="btn filled" onClick={missing || state.status === 'ready' ? goHome : () => void reload()}>
            {missing || state.status === 'ready' ? 'Back to library' : 'Try again'}
          </button>
        </div>
      </main>
    );
  }

  const locked = submission.reviewLocked === true;
  const viewed = viewQ === null ? undefined : rows[viewQ - 1]?.drawing;
  const { folder } = data;
  const total = submission.questionCount;
  const pct = total ? (stats.reviewed / total) * 100 : 0;
  const completedOn = new Date(submission.completedAt).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const answeredCount = Object.keys(submission.answers).length;

  return (
    <main className="page-root results-screen results-enter">
      <header className="bar sticky">
        <button className="icon-btn" aria-label="Back to library" onClick={goHome}>
          <ArrowLeft size={22} />
        </button>
        <div className="bar-title">
          <span className="bar-main">{folder.name}</span>
          <span className="bar-sub">
            Results · {stats.reviewed} / {total} reviewed{locked ? ' · locked' : ''}
          </span>
        </div>
        <div
          className="progress bar-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={stats.reviewed}
          aria-label="Review progress"
        >
          <span style={{ width: `${pct}%` }} />
        </div>
      </header>

      <section className="rsummary" aria-label="Test summary">
        <p className="rsummary-line">
          Completed {completedOn} · {answeredCount} of {total} answered
        </p>
        <ul className="rstats">
          <li className="right">
            <b>{stats.right}</b>
            <span>correct</span>
          </li>
          <li className="wrong">
            <b>{stats.wrong}</b>
            <span>missed</span>
          </li>
          <li>
            <b>{stats.blank}</b>
            <span>blank</span>
          </li>
          <li className="todo">
            <b>{stats.todo}</b>
            <span>to review</span>
          </li>
        </ul>
        {stats.firstTodo !== null ? (
          !locked && <button className="btn filled rsummary-btn" type="button" onClick={jumpToNext}>
            {stats.reviewed === 0 ? 'Start reviewing' : `Continue at question ${stats.firstTodo}`}
          </button>
        ) : (
          <p className="rsummary-done" role="status">
            Review complete: {stats.right} of {total} correct.
          </p>
        )}
        {locked && (
          <p className="rsummary-locked" role="status">
            Review locked. Nothing can be changed by accident.
          </p>
        )}
        <button className="btn text rsummary-lock" type="button" onClick={() => (locked ? setAskUnlock(true) : void setReviewLock(true))}>
          {locked ? <Unlock size={17} aria-hidden="true" /> : <Lock size={17} aria-hidden="true" />}
          {locked ? 'Unlock review' : 'Lock review'}
        </button>
      </section>

      <div className="filters" role="tablist" aria-label="Filter results">
        {(
          [
            ['all', 'All', total],
            ['todo', 'To review', stats.todo],
            ['missed', 'Missed or blank', stats.wrong + stats.blank],
            ['notes', 'Notes & drawings', stats.withExtras],
          ] as const
        ).map(([id, label, n]) => (
          <button key={id} role="tab" aria-selected={filter === id} className={`chip ${filter === id ? 'on' : ''}`} onClick={() => setFilter(id)}>
            {label} <span className="n">{n}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="empty small">
          <h2>{filter === 'todo' ? 'Everything is reviewed' : filter === 'missed' ? 'Nothing missed' : 'No notes or drawings'}</h2>
          <p>
            {filter === 'todo'
              ? `All ${plural(total, 'question')} have a correct answer.`
              : filter === 'missed'
                ? 'No reviewed question was answered wrongly or left blank.'
                : locked
                  ? 'Unlock the review to add notes or drawings.'
                  : 'Add a note or drawing to any question to save what you learned during review.'}
          </p>
        </div>
      ) : (
        <ol className="rcards">
          {visible.map((row, index) => (
            <ResultCard
              key={row.q}
              q={row.q}
              index={index}
              optionCount={submission.optionCount}
              answer={row.answer}
              correct={row.correct}
              state={row.state}
              note={row.note}
              drawing={row.drawing}
              expanded={expanded.has(row.q)}
              onSelect={selectCorrect}
              onToggle={toggle}
              onNote={openNote}
              onDraw={openDraw}
              locked={locked}
              onView={setViewQ}
            />
          ))}
        </ol>
      )}

      {editor?.kind === 'note' && (
        <NoteEditor
          key={`n${editor.q}`}
          q={editor.q}
          initial={rows[editor.q - 1]?.note ?? null}
          onSave={(text) => saveReviewNote(editor.q, text)}
          onDelete={() => deleteReviewNote(editor.q)}
          onClose={closeEditor}
        />
      )}
      {editor?.kind === 'draw' && (
        <DrawingEditor
          key={`d${editor.q}`}
          q={editor.q}
          initial={rows[editor.q - 1]?.drawing ?? null}
          onSave={(drawing) => saveReviewDrawing(editor.q, drawing)}
          onDelete={() => deleteReviewDrawing(editor.q)}
          onClose={closeEditor}
        />
      )}
      {askUnlock && (
        <ConfirmDialog
          title="Unlock this review?"
          message="You will be able to change correct answers, notes and drawings again."
          confirmLabel="Unlock"
          cancelLabel="Keep locked"
          onCancel={() => setAskUnlock(false)}
          onConfirm={() => {
            setAskUnlock(false);
            void setReviewLock(false);
          }}
        />
      )}
      {viewed && (
        <Dialog
          title={`Drawing for question ${viewQ}`}
          variant="sheet"
          onClose={() => setViewQ(null)}
          actions={
            <button className="btn text accent" type="button" onClick={() => setViewQ(null)}>
              Close
            </button>
          }
        >
          <div className="viewer-draw">
            <DrawingPreview data={viewed} />
          </div>
        </Dialog>
      )}
    </main>
  );
}

interface CardProps {
  q: number;
  index: number;
  optionCount: number;
  answer: number | undefined;
  correct: number | undefined;
  state: ReviewState;
  note: string | undefined;
  drawing: DrawingData | undefined;
  expanded: boolean;
  onSelect: (q: number, option: number) => void;
  onToggle: (q: number) => void;
  onNote: (q: number) => void;
  onDraw: (q: number) => void;
  locked: boolean;
  onView: (q: number) => void;
}

const ResultCard = memo(function ResultCard({ q, index, optionCount, answer, correct, state, note, drawing, expanded, onSelect, onToggle, onNote, onDraw, locked, onView }: CardProps) {
  const Icon = STATE_ICON[state];
  const options = letters(optionCount);
  const yours = answer === undefined ? 'not answered' : `option ${letter(answer)}`;
  return (
    <li className={`rcard is-${state}`} data-rq={q} style={{ '--folder-delay': `${Math.min(index, 8) * 45}ms` } as CSSProperties}>
      <div className="rhead">
        <span className="rnum" aria-hidden="true">
          {q}
        </span>
        <span key={state} className={`rbadge ${state}`}>
          <Icon size={14} strokeWidth={2.6} aria-hidden="true" />
          {STATE_LABEL[state]}
        </span>

      </div>

      <div className="rblock">
        <span className="rlabel">Your answer</span>
        <div className="ropts mine" role="img" aria-label={`Question ${q}, your answer: ${yours}`} style={{ '--n': optionCount } as CSSProperties}>
          {options.map((l, i) => (
            <span key={l} className={'rbubble' + (answer === i ? ' mine' : '')} aria-hidden="true">
              {l}
            </span>
          ))}
        </div>
        {answer === undefined && <span className="rnote">You left this one blank.</span>}
      </div>

      <div className="rblock">
        <span className="rlabel pick">Correct answer</span>
        <div className="ropts" role="group" aria-label={`Question ${q}, mark the correct answer`} style={{ '--n': optionCount } as CSSProperties}>
          {options.map((l, i) => (
            <button
              key={l}
              type="button"
              className={'rbubble pick' + (correct === i ? ' on' : '')}
              aria-pressed={correct === i}
              aria-label={`Question ${q}, mark option ${l} as correct`}
              disabled={locked}
              onClick={() => onSelect(q, i)}
            >
              {correct === i ? <Check size={18} strokeWidth={3} aria-hidden="true" /> : l}
            </button>
          ))}
        </div>
        {correct === undefined && <span className="rnote">{locked ? 'No correct answer marked.' : 'Tap the right option once you know it.'}</span>}
        {correct !== undefined && (
          <span className="rnote sr-only">
            Correct answer: option {letter(correct)}. Your answer: {yours}.
          </span>
        )}
      </div>

      {!locked && <div className="rtools" aria-label={`Study notes for question ${q}`}>
        <button type="button" className={`rtool${note ? ' has' : ''}`} aria-label={note ? `Edit note for question ${q}` : `Add note for question ${q}`} onClick={() => onNote(q)}>
          <FileText size={16} aria-hidden="true" /> {note ? 'Edit note' : 'Add note'}
        </button>
        <button type="button" className={`rtool${drawing ? ' has' : ''}`} aria-label={drawing ? `Edit drawing for question ${q}` : `Add drawing for question ${q}`} onClick={() => onDraw(q)}>
          <PencilLine size={16} aria-hidden="true" /> {drawing ? 'Edit drawing' : 'Add drawing'}
        </button>
      </div>}

      {(note || drawing) && (
        <div className="att">
          {note && <NoteText text={note} expanded={expanded} onToggle={() => onToggle(q)} />}
          {drawing && (
            <button className="dthumb" aria-label={`Open drawing for question ${q}`} onClick={() => (locked ? onView(q) : onDraw(q))}>
              <DrawingPreview data={drawing} />
            </button>
          )}
        </div>
      )}
    </li>
  );
});
