import { ArrowLeft } from 'lucide-react';
import { OPTION_COUNTS, letter } from '../model';
import type { AppSettings } from '../settings';

interface Props {
  settings: AppSettings;
  onChange: (settings: AppSettings) => void;
  onBack: () => void;
}

export function SettingsScreen({ settings, onChange, onBack }: Props) {
  const patch = (change: Partial<AppSettings>) => onChange({ ...settings, ...change });

  return (
    <main className="page-root settings-screen">
      <header className="bar">
        <button className="icon-btn" aria-label="Back to library" onClick={onBack}>
          <ArrowLeft size={22} />
        </button>
        <h1 className="screen-title">Settings</h1>
      </header>

      <div className="settings-scroll">
        <section className="settings-card" aria-label="App behavior">
          <button
            className="settings-row"
            type="button"
            role="switch"
            aria-checked={settings.calmMode}
            onClick={() => patch({ calmMode: !settings.calmMode })}
          >
            <span>
              <b>Calm mode</b>
              <small>Fewer sparkles, no sliding.</small>
            </span>
            <span className="settings-track"><i /></span>
          </button>
          <div className="settings-separator" />
          <button
            className="settings-row"
            type="button"
            role="switch"
            aria-checked={settings.groupByFives}
            onClick={() => patch({ groupByFives: !settings.groupByFives })}
          >
            <span>
              <b>Group by fives</b>
              <small>Leave a gap after every fifth question.</small>
            </span>
            <span className="settings-track"><i /></span>
          </button>
        </section>

        <section className="settings-section">
          <span className="settings-label">DEFAULT ANSWERS PER QUESTION</span>
          <div className="settings-options" role="group" aria-label="Default answers per question">
            {OPTION_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                className={'settings-option' + (settings.defaultOptionCount === count ? ' on' : '')}
                aria-pressed={settings.defaultOptionCount === count}
                onClick={() => patch({ defaultOptionCount: count })}
              >
                {count} <small>(A–{letter(count - 1)})</small>
              </button>
            ))}
          </div>
          <p className="settings-hint">Used when you forge a new tome.</p>
        </section>
      </div>
    </main>
  );
}
