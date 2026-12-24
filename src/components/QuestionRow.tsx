import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { FileText, PencilLine } from 'lucide-react';
import { letters, type DrawingRec, type NoteRec } from '../model';
import { DrawingPreview } from './DrawingPreview';

interface RowProps {
  q: number;
  optionCount: number;
  answer: number | undefined;
  note: NoteRec | undefined;
  drawing: DrawingRec | undefined;
  expanded: boolean;
  answersLocked: boolean;
  actionsLocked?: boolean;
  onSelect: (q: number, option: number) => void;
  onNote: (q: number) => void;
  onDraw: (q: number) => void;
  onToggle: (q: number) => void;
}

export const QuestionRow = memo(function QuestionRow({ q, optionCount, answer, note, drawing, expanded, answersLocked, actionsLocked = false, onSelect, onNote, onDraw, onToggle }: RowProps) {
  const hasNote = !!note;
  const hasDrawing = !!drawing;
  return (
    <li className={`row qcard ${answer !== undefined ? 'done' : ''} ${q % 5 === 0 ? 'g5' : ''}`} data-q={q}>
      <div className="row-main">
        <div className="row-head">
          <span className="qnum" aria-hidden="true">
            {q}
          </span>
          <span className="qtag" aria-hidden="true">
            {answer !== undefined ? `Answered · ${letters(optionCount)[answer]}` : 'Not answered'}
          </span>
          <div className="acts">
            <button className={`act ${hasNote ? 'has' : ''}`} aria-label={hasNote ? `Edit note for question ${q}` : `Add note to question ${q}`} disabled={actionsLocked} onClick={() => onNote(q)}>
              <FileText size={18} />
            </button>
            <button className={`act ${hasDrawing ? 'has' : ''}`} aria-label={hasDrawing ? `Edit drawing for question ${q}` : `Add drawing to question ${q}`} disabled={actionsLocked} onClick={() => onDraw(q)}>
              <PencilLine size={18} />
            </button>
          </div>
        </div>
        <div className="opts" role="group" aria-label={`Question ${q} answer`} style={{ '--n': optionCount } as CSSProperties}>
          {letters(optionCount).map((l, i) => (
            <button
              key={l}
              className={`bubble ${answer === i ? 'on' : ''}`}
              aria-pressed={answer === i}
              aria-label={`Question ${q}, option ${l}`}
              disabled={answersLocked}
              onClick={() => onSelect(q, i)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {(hasNote || hasDrawing) && (
        <div className="att">
          {note && <NoteText text={note.text} expanded={expanded} onToggle={() => onToggle(q)} />}
          {drawing && (
            <button className="dthumb" aria-label={`Open drawing for question ${q}`} onClick={() => onDraw(q)}>
              <DrawingPreview data={drawing.data} />
            </button>
          )}
        </div>
      )}
    </li>
  );
});

export function NoteText({ text, expanded, onToggle }: { text: string; expanded: boolean; onToggle: () => void }) {
  const el = useRef<HTMLParagraphElement>(null);
  const [clamped, setClamped] = useState(false);

  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const measure = () => {
      if (!expanded) setClamped(node.scrollHeight > node.clientHeight + 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [text, expanded]);

  const expandable = clamped || expanded;
  return (
    <div className="note">
      <p ref={el} className={`note-text ${expanded ? 'open' : ''}`} onClick={expandable ? onToggle : undefined}>
        {text}
      </p>
      {expandable && (
        <button className="more" onClick={onToggle} aria-expanded={expanded}>
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}
