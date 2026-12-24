import { useEffect, useId, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { createFolder, previewConfigChange, renameFolder, updateFolderConfig } from '../db';
import { MAX_QUESTIONS, MIN_QUESTIONS, OPTION_COUNTS, clampInt, letters, plural, type ConfigImpact, type Folder } from '../model';
import { toast } from '../toast';
import { Dialog } from './Dialog';

interface Props {
  mode: 'create' | 'edit' | 'rename';
  folder?: Folder;
  onClose: () => void;
  onDone: (folder?: Folder) => void;
}

export function FolderDialog({ mode, folder, onClose, onDone }: Props) {
  const [name, setName] = useState(folder?.name ?? '');
  const [qText, setQText] = useState(String(folder?.questionCount ?? 20));
  const [options, setOptions] = useState(folder?.optionCount ?? 4);
  const [hourglassChoice, setHourglassChoice] = useState<number | 'custom' | null>(() => {
    const value = folder?.timeLimitSeconds ?? null;
    return value === null || [900, 1800, 3600, 5400].includes(value) ? value : 'custom';
  });
  const [customMinutes, setCustomMinutes] = useState(() => folder?.timeLimitSeconds ? String(Math.round(folder.timeLimitSeconds / 60)) : '');
  const [impact, setImpact] = useState<ConfigImpact | null>(null);
  const [busy, setBusy] = useState(false);
  const nameId = useId();
  const qId = useId();

  const qParsed = /^\d+$/.test(qText.trim()) ? Number(qText) : NaN;
  const qValid = Number.isInteger(qParsed) && qParsed >= MIN_QUESTIONS && qParsed <= MAX_QUESTIONS;
  const nameValid = name.trim().length > 0;
  const showConfig = mode !== 'rename';
  const parsedCustomMinutes = /^\d+$/.test(customMinutes.trim()) ? Number(customMinutes) : NaN;
  const hourglassValid = hourglassChoice !== 'custom' || (Number.isInteger(parsedCustomMinutes) && parsedCustomMinutes >= 1 && parsedCustomMinutes <= 300);
  const timeLimitSeconds = hourglassChoice === 'custom'
    ? hourglassValid ? parsedCustomMinutes * 60 : null
    : hourglassChoice;
  const valid = nameValid && (!showConfig || (qValid && hourglassValid));

  // In edit mode, tell the person exactly what a smaller sheet would remove.
  useEffect(() => {
    if (mode !== 'edit' || !folder || !qValid) {
      setImpact(null);
      return;
    }
    let live = true;
    previewConfigChange(folder.id, qParsed, options)
      .then((i) => live && setImpact(i))
      .catch(() => live && setImpact(null));
    return () => {
      live = false;
    };
  }, [mode, folder, qParsed, qValid, options]);

  const destructive = !!impact && (impact.answers > 0 || impact.notes > 0 || impact.drawings > 0);
  const unchanged = mode === 'edit' && folder && name.trim() === folder.name && qParsed === folder.questionCount && options === folder.optionCount && timeLimitSeconds === (folder.timeLimitSeconds ?? null);

  const step = (delta: number) => setQText(String(clampInt((qValid ? qParsed : MIN_QUESTIONS) + delta, MIN_QUESTIONS, MAX_QUESTIONS)));

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      if (mode === 'create') {
        onDone(await createFolder(name, qParsed, options, { timeLimitSeconds }));
      } else if (mode === 'rename' && folder) {
        await renameFolder(folder.id, name);
        onDone();
      } else if (folder) {
        await updateFolderConfig(folder.id, name, qParsed, options, timeLimitSeconds);
        onDone();
      }
    } catch {
      toast('Could not save the tome.');
      setBusy(false);
    }
  };

  const title = mode === 'create' ? 'New tome' : mode === 'rename' ? 'Rename tome' : 'Edit setup';
  const submitLabel = mode === 'create' ? 'Create' : destructive ? 'Apply and delete' : 'Save';

  return (
    <Dialog
      title={title}
      variant="sheet"
      onClose={onClose}
      actions={
        <>
          <button className="btn text" onClick={onClose}>
            Cancel
          </button>
          <button className={`btn text ${destructive ? 'danger' : 'accent'}`} disabled={!valid || busy || !!unchanged} onClick={submit}>
            {submitLabel}
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor={nameId}>Name</label>
        <input
          id={nameId}
          className="input"
          value={name}
          maxLength={60}
          autoFocus={mode !== 'edit'}
          placeholder="e.g. Math Tests"
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && mode === 'rename' && void submit()}
        />
      </div>

      {showConfig && (
        <>
          <div className="field">
            <label htmlFor={qId}>Number of questions</label>
            <div className="stepper">
              <button className="icon-btn" aria-label="Fewer questions" disabled={qValid && qParsed <= MIN_QUESTIONS} onClick={() => step(-1)}>
                <Minus size={18} />
              </button>
              <input
                id={qId}
                className="input num"
                inputMode="numeric"
                value={qText}
                aria-invalid={!qValid}
                onChange={(e) => setQText(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
              />
              <button className="icon-btn" aria-label="More questions" disabled={qValid && qParsed >= MAX_QUESTIONS} onClick={() => step(1)}>
                <Plus size={18} />
              </button>
            </div>
            {!qValid && <p className="hint error">Enter a number from {MIN_QUESTIONS} to {MAX_QUESTIONS}.</p>}
          </div>

          <div className="field">
            <span className="label" id={`${qId}-o`}>
              Answer options
            </span>
            <div className="seg wide" role="group" aria-labelledby={`${qId}-o`}>
              {OPTION_COUNTS.map((n) => (
                <button key={n} className={n === options ? 'on' : ''} aria-pressed={n === options} onClick={() => setOptions(n)}>
                  {n}
                </button>
              ))}
            </div>
            <p className="hint">Each question offers {letters(options).join(', ')}.</p>
          </div>

          <div className="field hourglass-field">
            <span className="label">Hourglass (optional)</span>
            <div className="hourglass-options" role="group" aria-label="Hourglass duration">
              {[
                { value: null, label: 'No limit' },
                { value: 900, label: '15 min' },
                { value: 1800, label: '30 min' },
                { value: 3600, label: '1 hr' },
                { value: 5400, label: '90 min' },
                { value: 'custom' as const, label: 'Custom' },
              ].map((choice) => (
                <button
                  key={String(choice.value)}
                  type="button"
                  className={hourglassChoice === choice.value ? 'on' : ''}
                  aria-pressed={hourglassChoice === choice.value}
                  onClick={() => setHourglassChoice(choice.value)}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            {hourglassChoice === 'custom' && (
              <div className="hourglass-custom">
                <label htmlFor={qId + '-custom'}>Minutes for the whole tome (1 to 300)</label>
                <input
                  id={qId + '-custom'}
                  className="input num"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={300}
                  value={customMinutes}
                  placeholder="45"
                  aria-invalid={!hourglassValid}
                  onChange={(event) => setCustomMinutes(event.target.value.replace(/[^\d]/g, '').slice(0, 3))}
                />
                {!hourglassValid && <p className="hint error">Enter 1 to 300 minutes.</p>}
              </div>
            )}
            <p className="hint">Leave it on “No limit” to answer at your own pace.</p>
          </div>
        </>
      )}

      {destructive && impact && (
        <div className="warn" role="alert">
          <strong>Some data won’t fit the new setup</strong>
          <span>
            {[
              impact.answers && plural(impact.answers, 'answer'),
              impact.notes && plural(impact.notes, 'note'),
              impact.drawings && plural(impact.drawings, 'drawing'),
            ]
              .filter(Boolean)
              .join(', ')}{' '}
            will be deleted.
            {impact.removedFrom !== null && ` Questions ${impact.removedFrom} onwards are removed.`}
            {impact.removedOptions.length > 0 && ` Answers marked ${impact.removedOptions.join(', ')} no longer exist as options.`}
          </span>
        </div>
      )}
    </Dialog>
  );
}
