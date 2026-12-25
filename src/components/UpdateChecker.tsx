import { useState } from 'react';
import { ArrowLeft, Check, ExternalLink, RefreshCw } from 'lucide-react';

interface ReleaseInfo {
  tag_name: string;
  name: string;
  html_url: string;
  published_at: string | null;
  body?: string | null;
}

type CheckState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'latest'; release: ReleaseInfo; checkedAt: string }
  | { status: 'update'; release: ReleaseInfo; checkedAt: string }
  | { status: 'error' };

const CURRENT_BUILD_CODE = Number(import.meta.env.VITE_ANDROID_VERSION_CODE || 0);

const CHANGELOG = [
  { version: '1.0.2', date: 'Dec 25, 2026', changes: ['Lock a review so its answers, notes and drawings cannot be changed by accident'] },
  { version: '1.0.1', date: 'Dec 24, 2026', changes: ['The Update checker no longer reports the installed version as new'] },
  { version: '1.0.0', date: 'Dec 20, 2026', changes: ['A floating menu replaces the bottom tabs', 'Optional hourglass for each tome, with locked answers when the sand runs out', 'Settings and the Update checker arrive'] },
  { version: '0.4.0', date: 'Dec 19, 2026', changes: ['Forge sets the number of questions and answers for each tome', 'Edit setup shows exactly what would be removed'] },
  { version: '0.3.0', date: 'Dec 18, 2026', changes: ['Notes and pen sketches on every question', 'Filters for unanswered questions and questions with notes'] },
  { version: '0.1.0', date: 'Dec 17, 2026', changes: ['First release: the Library and answer sheets'] },
];

function releaseBuildCode(tag: string): number | null {
  const match = tag.match(/^build-(\d+)$/i);
  return match ? Number(match[1]) : null;
}

export function UpdateChecker({ onBack }: { onBack: () => void }) {
  const [state, setState] = useState<CheckState>({ status: 'idle' });

  const checkForUpdates = async () => {
    setState({ status: 'checking' });
    try {
      const response = await fetch('https://api.github.com/repos/GrollynTroll/Elnor/releases/latest', {
        headers: { Accept: 'application/vnd.github+json' },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Release lookup failed');
      const release = await response.json() as ReleaseInfo;
      if (!release.tag_name || !release.html_url) throw new Error('Invalid release response');

      const latestCode = releaseBuildCode(release.tag_name);
      const hasUpdate = latestCode !== null && (!CURRENT_BUILD_CODE || latestCode > CURRENT_BUILD_CODE);
      const checkedAt = new Date().toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
      setState(hasUpdate ? { status: 'update', release, checkedAt } : { status: 'latest', release, checkedAt });
    } catch {
      setState({ status: 'error' });
    }
  };

  const openRelease = (url: string) => {
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) window.location.assign(url);
  };

  const isChecking = state.status === 'checking';
  const hasUpdate = state.status === 'update';
  const isLatest = state.status === 'latest';
  const release = state.status === 'update' || state.status === 'latest' ? state.release : null;
  const checkedAt = state.status === 'update' || state.status === 'latest' ? state.checkedAt : null;
  const title = isChecking
    ? 'Consulting the archives…'
    : hasUpdate
      ? 'A new edition awaits.'
      : isLatest
        ? 'You hold the latest edition.'
        : state.status === 'error'
          ? 'The archives are out of reach.'
          : 'Version 1.0.2';
  const subtitle = isChecking
    ? 'Checking the latest Elnora release on GitHub.'
    : hasUpdate
      ? 'Build ' + (release ? releaseBuildCode(release.tag_name) : '') + ' is ready to view.'
      : isLatest
        ? 'Latest release: ' + (release?.name || release?.tag_name) + '. Checked ' + checkedAt + '.'
        : state.status === 'error'
          ? 'Could not reach GitHub. Check your connection and try again.'
          : 'Not checked yet.';

  return (
    <main className="page-root updates-screen">
      <header className="bar">
        <button className="icon-btn" aria-label="Back to library" onClick={onBack}>
          <ArrowLeft size={22} />
        </button>
        <h1 className="screen-title">Update Checker</h1>
      </header>

      <div className="updates-scroll">
        <section className="settings-card update-box">
          <div className={'update-rune' + (isChecking ? ' spin' : '')}>
            {isLatest ? <Check size={42} /> : <RefreshCw size={42} />}
          </div>
          <h2>{title}</h2>
          <p aria-live="polite">{subtitle}</p>
          {hasUpdate && release ? (
            <button className="update-button" type="button" onClick={() => openRelease(release.html_url)}>
              <ExternalLink size={17} /> View update
            </button>
          ) : (
            <button className="update-button" type="button" disabled={isChecking} onClick={() => void checkForUpdates()}>
              <RefreshCw size={17} /> {isChecking ? 'Checking…' : state.status === 'error' ? 'Try again' : isLatest ? 'Check again' : 'Check for updates'}
            </button>
          )}
          {isLatest && release && (
            <button className="update-link" type="button" onClick={() => openRelease(release.html_url)}>
              Open latest release
            </button>
          )}
          {!CURRENT_BUILD_CODE && <small className="update-build">Development build · Android build number is supplied by release builds.</small>}
        </section>

        <section className="update-log">
          <span className="settings-label">UPDATE LOG</span>
          {CHANGELOG.map((entry) => (
            <article className="settings-card log-card" key={entry.version}>
              <div className="log-heading">
                <b>v{entry.version}</b>
                {entry.version === '1.0.2' && <em>CURRENT</em>}
                <small>{entry.date}</small>
              </div>
              <ul>
                {entry.changes.map((change) => <li key={change}>{change}</li>)}
              </ul>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
