import { useId, useRef, useState } from 'react';
import { ArrowLeft, FolderPlus, Minus, Plus } from 'lucide-react';
import { createFolder } from '../db';
import { MAX_QUESTIONS, MIN_QUESTIONS, OPTION_COUNTS, clampInt, TOME_EMBLEMS, type Folder, type TomeFolder } from '../model';
import { useBackToClose } from '../nav';
import { toast } from '../toast';
import { formatTimeLimit } from '../hourglass';
import { useKeepFocusedVisible } from '../viewport';
import { TomeFolderNameDialog } from './TomeFolders';

interface Props {
  defaultOptionCount: number;
  /** Folders to choose from, and the one preselected (null = Library). */
  tomeFolders: TomeFolder[];
  defaultTomeFolderId: string | null;
  onTomeFolderCreated: (folder: TomeFolder) => void;
  onClose: () => void;
  onCreated: (folder: Folder) => void;
}

export function ForgeTome({ defaultOptionCount, tomeFolders, defaultTomeFolderId, onTomeFolderCreated, onClose, onCreated }: Props) {
  const formId = useId();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState(0);
  const [questionText, setQuestionText] = useState('20');
  const [optionCount, setOptionCount] = useState<number>(defaultOptionCount);
  const [hourglassChoice, setHourglassChoice] = useState<number | 'custom' | null>(null);
  const [customMinutes, setCustomMinutes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sealedName, setSealedName] = useState('');
  const [sealedCount, setSealedCount] = useState(0);
  const [sealedOptionCount, setSealedOptionCount] = useState(defaultOptionCount);
  const [sealedTimeLimit, setSealedTimeLimit] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const [tomeFolderId, setTomeFolderId] = useState<string | null>(defaultTomeFolderId);
  const [sealedFolderName, setSealedFolderName] = useState('');
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const runeRef = useRef<HTMLDivElement>(null);
  const anotherRef = useRef<HTMLButtonElement>(null);
  const appRef = useRef<HTMLElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches).current;

  useBackToClose(onClose);
  useKeepFocusedVisible(appRef);

  const parsedQuestionCount = /^\d+$/.test(questionText.trim()) ? Number(questionText) : NaN;
  const questionCountValid = Number.isInteger(parsedQuestionCount)
    && parsedQuestionCount >= MIN_QUESTIONS
    && parsedQuestionCount <= MAX_QUESTIONS;
  const questionCount = questionCountValid ? parsedQuestionCount : MIN_QUESTIONS;
  const parsedCustomMinutes = /^\d+$/.test(customMinutes.trim()) ? Number(customMinutes) : NaN;
  const hourglassValid = hourglassChoice !== 'custom' || (Number.isInteger(parsedCustomMinutes) && parsedCustomMinutes >= 1 && parsedCustomMinutes <= 300);
  const hourglassSeconds = hourglassChoice === 'custom'
    ? hourglassValid ? parsedCustomMinutes * 60 : null
    : hourglassChoice;

  const changeQuestionCount = (delta: number) => {
    const base = questionCountValid ? parsedQuestionCount : MIN_QUESTIONS;
    setQuestionText(String(clampInt(base + delta, MIN_QUESTIONS, MAX_QUESTIONS)));
    setError('');
  };

  const burst = (element: HTMLElement | null, count = 10) => {
    if (reduceMotion || !element || !appRef.current || !fxRef.current) return;
    const appRect = appRef.current.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    const cx = rect.left + rect.width / 2 - appRect.left;
    const cy = rect.top + rect.height / 2 - appRect.top;
    for (let i = 0; i < count; i++) {
      const particle = document.createElement('i');
      particle.className = 'forge-spark';
      particle.style.cssText = 'left:' + cx + 'px;top:' + cy + 'px;background:' + (i % 2 ? '#E3B04B' : '#B9AEDC');
      fxRef.current.append(particle);
      const angle = Math.random() * Math.PI * 2;
      const distance = 36 + Math.random() * 50;
      const dx = Math.cos(angle) * distance;
      const dy = Math.sin(angle) * distance;
      particle.animate(
        [
          { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
          { transform: 'translate(calc(-50% + ' + dx + 'px),calc(-50% + ' + dy + 'px)) scale(0)', opacity: 0 },
        ],
        { duration: 550 + Math.random() * 300, easing: 'ease-out' },
      ).onfinish = () => particle.remove();
    }
  };

  const selectIcon = (index: number, element: HTMLElement) => {
    setIcon(index);
    setPreviewRevision((value) => value + 1);
    setError('');
    burst(element, 8);
  };

  const seal = async () => {
    const tomeName = name.trim();
    if (!tomeName || !questionCountValid) {
      setError(!tomeName && !questionCountValid
        ? 'Name your tome and choose a question count from 1 to 500.'
        : !tomeName
          ? 'Give your tome a name before sealing it.'
          : 'Choose a question count from 1 to 500.');
      if (!reduceMotion) {
        const button = document.getElementById(formId + '-seal');
        button?.classList.remove('forge-shake');
        void button?.getBoundingClientRect();
        button?.classList.add('forge-shake');
      }
      return;
    }
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      if (!hourglassValid) {
        setError('Enter a custom hourglass between 1 and 300 minutes, or choose No limit.');
        setBusy(false);
        return;
      }
      const created = await createFolder(tomeName, questionCount, optionCount, { icon, timeLimitSeconds: hourglassSeconds, tomeFolderId });
      onCreated(created);
      setSealedName(tomeName);
      setSealedFolderName(tomeFolders.find((f) => f.id === created.tomeFolderId)?.name ?? 'Library');
      setSealedCount(questionCount);
      setSealedOptionCount(optionCount);
      setSealedTimeLimit(hourglassSeconds);
      setDone(true);
      window.setTimeout(() => {
        burst(runeRef.current, 22);
        anotherRef.current?.focus();
      }, reduceMotion ? 0 : 500);
    } catch {
      toast('Could not seal this tome. Your draft is still here.');
      setBusy(false);
    }
  };

  const forgeAnother = () => {
    setDone(false);
    setName('');
    setQuestionText('20');
    setOptionCount(defaultOptionCount);
    setHourglassChoice(null);
    setCustomMinutes('');
    setIcon(0);
    setPreviewRevision((value) => value + 1);
    setError('');
    setBusy(false);
    scrollRef.current?.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  const emblem = TOME_EMBLEMS[icon] ?? TOME_EMBLEMS[0];

  return (
    <section className="screen forge-screen" ref={appRef} role="region" aria-label="Forge a test">
      <div className="forge-head">
        <button className="icon-btn" aria-label="Back to library" onClick={onClose}>
          <ArrowLeft size={22} />
        </button>
        <h1>Forge a Test</h1>
      </div>

      <div className="forge-scroll" ref={scrollRef}>
        <label className="forge-label" htmlFor={formId + '-name'}>NAME OF THE TOME</label>
        <input className="forge-field" id={formId + '-name'} value={name} placeholder="Biology Midterm" maxLength={40} autoComplete="off"
          onChange={(event) => { setName(event.target.value); setError(''); }} />

        <div className="forge-section">
          <span className="forge-label" id={formId + '-icon-label'}>EMBLEM</span>
          <div className="forge-icons" role="radiogroup" aria-labelledby={formId + '-icon-label'}>
            {TOME_EMBLEMS.map((item, index) => (
              <label className="forge-icon" key={item.n}>
                <input type="radio" name={formId + '-emblem'} value={index} aria-label={item.n} checked={icon === index}
                  onChange={(event) => {
                    const span = event.currentTarget.nextElementSibling;
                    selectIcon(index, span instanceof HTMLElement ? span : event.currentTarget);
                  }} />
                <span>
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={item.d} />
                  </svg>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="forge-section">
          <span className="forge-label">HOW IT APPEARS IN YOUR LIBRARY</span>
          <div className="forge-tome-preview" aria-live="polite">
            <span className="forge-emblem forge-swap" key={previewRevision}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={emblem.d} />
              </svg>
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <b className={name.trim() ? '' : 'empty'}>{name.trim() || 'Untitled tome'}</b>
              <small>{questionCountValid ? parsedQuestionCount : '—'} questions · A–{String.fromCharCode(64 + optionCount)}{hourglassSeconds ? ' · ' + formatTimeLimit(hourglassSeconds) : ''}</small>
            </span>
          </div>
        </div>

        <div className="forge-section">
          <span className="forge-label" id={formId + '-folder-label'}>FOLDER</span>
          <div className="forge-folders" role="radiogroup" aria-labelledby={formId + '-folder-label'}>
            {[{ id: null as string | null, name: 'Library' }, ...tomeFolders].map((option) => (
              <button
                key={option.id ?? 'library'}
                type="button"
                role="radio"
                aria-checked={tomeFolderId === option.id}
                className={'forge-option-choice forge-folder-choice' + (tomeFolderId === option.id ? ' on' : '')}
                onClick={() => setTomeFolderId(option.id)}
              >
                {option.name}
              </button>
            ))}
            <button type="button" className="forge-option-choice forge-folder-choice forge-folder-new" onClick={() => setNewFolderOpen(true)}>
              <FolderPlus size={16} aria-hidden="true" /> New folder
            </button>
          </div>
          <p className="forge-setting-hint">New tomes land in the Library unless you choose a folder.</p>
        </div>

        <div className="forge-section" style={{ marginTop: 28 }}>
          <span className="forge-label">TEST SETUP</span>

          <div className="forge-setting-card forge-rise">
            <span className="forge-label">NUMBER OF QUESTIONS</span>
            <div className="forge-count-control">
              <button
                className="forge-count-step"
                type="button"
                aria-label="One fewer question"
                disabled={questionCountValid && parsedQuestionCount <= MIN_QUESTIONS}
                onClick={() => changeQuestionCount(-1)}
              >
                <Minus size={19} strokeWidth={2.4} />
              </button>
              <label className="forge-count-input-wrap">
                <span className="sr-only">Number of questions</span>
                <input
                  className="forge-count-input"
                  type="number"
                  inputMode="numeric"
                  min={MIN_QUESTIONS}
                  max={MAX_QUESTIONS}
                  step="1"
                  value={questionText}
                  aria-invalid={!questionCountValid}
                  onChange={(event) => {
                    setQuestionText(event.target.value.replace(/[^\d]/g, '').slice(0, 3));
                    setError('');
                  }}
                />
              </label>
              <button
                className="forge-count-step"
                type="button"
                aria-label="One more question"
                disabled={questionCountValid && parsedQuestionCount >= MAX_QUESTIONS}
                onClick={() => changeQuestionCount(1)}
              >
                <Plus size={19} strokeWidth={2.4} />
              </button>
            </div>
            <p className="forge-setting-hint">Choose how many questions this tome will contain.</p>
          </div>

          <div className="forge-setting-card forge-rise" style={{ animationDelay: '70ms' }}>
            <span className="forge-label">NUMBER OF ANSWERS</span>
            <div className="forge-option-count" role="group" aria-label="Answers per question">
              {OPTION_COUNTS.map((count) => (
                <button
                  key={count}
                  type="button"
                  className={`forge-option-choice ${optionCount === count ? 'on' : ''}`}
                  aria-pressed={optionCount === count}
                  onClick={() => {
                    setOptionCount(count);
                    setError('');
                  }}
                >
                  {count}
                </button>
              ))}
            </div>
            <p className="forge-setting-hint">Answer choices available for every question.</p>
          </div>

          <div className="forge-setting-card forge-rise" style={{ animationDelay: '140ms' }}>
            <span className="forge-label">HOURGLASS (OPTIONAL)</span>
            <div className="forge-option-count hourglass-options" role="group" aria-label="Hourglass duration">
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
                  className={'forge-option-choice' + (hourglassChoice === choice.value ? ' on' : '')}
                  aria-pressed={hourglassChoice === choice.value}
                  onClick={() => { setHourglassChoice(choice.value); setError(''); }}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            {hourglassChoice === 'custom' && (
              <div className="hourglass-custom">
                <label className="forge-setting-hint" htmlFor={formId + '-custom-minutes'}>Minutes for the whole tome (1 to 300)</label>
                <input
                  id={formId + '-custom-minutes'}
                  className="forge-count-input hourglass-custom-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={300}
                  value={customMinutes}
                  placeholder="45"
                  aria-invalid={!hourglassValid}
                  onChange={(event) => { setCustomMinutes(event.target.value.replace(/[^\d]/g, '').slice(0, 3)); setError(''); }}
                />
                {!hourglassValid && <p className="forge-setting-hint error">Enter 1 to 300 minutes.</p>}
              </div>
            )}
            <p className="forge-setting-hint">Leave it on “No limit” to answer at your own pace.</p>
          </div>
        </div>
      </div>

      <div className="forge-dock">
        <p className="forge-error" role="alert">{error}</p>
        <button id={formId + '-seal'} className="forge-btn" type="button" disabled={busy} onClick={seal}>
          {busy ? 'Sealing…' : 'Seal the tome'}
        </button>
      </div>

      <div className={'forge-done' + (done ? ' on' : '')} role="dialog" aria-modal="true" aria-hidden={!done} aria-labelledby={formId + '-done-title'}>
        <div className="forge-rune" ref={runeRef}>
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#E3B04B" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={emblem.d} />
          </svg>
        </div>
        <h1 id={formId + '-done-title'}>Tome sealed.</h1>
        <p>{sealedName} has {sealedCount} question{sealedCount === 1 ? '' : 's'} with {sealedOptionCount} answers each{sealedTimeLimit ? ' and a ' + formatTimeLimit(sealedTimeLimit) + ' hourglass' : ''}. It waits in {sealedFolderName}.</p>
        <button className="forge-btn" ref={anotherRef} type="button" onClick={forgeAnother}>Forge another test</button>
      </div>
      <div className="forge-fx" ref={fxRef} aria-hidden="true" />
      {newFolderOpen && (
        <TomeFolderNameDialog
          mode="create"
          existing={tomeFolders}
          onClose={() => setNewFolderOpen(false)}
          onDone={(created) => {
            setNewFolderOpen(false);
            if (created) {
              onTomeFolderCreated(created);
              setTomeFolderId(created.id);
            }
          }}
        />
      )}
    </section>
  );
}
