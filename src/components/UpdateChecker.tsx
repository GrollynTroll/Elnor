import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Download, RefreshCw } from 'lucide-react';

interface ReleaseInfo {
  tag_name: string;
  name: string;
  html_url: string;
  published_at: string | null;
  body?: string | null;
  assets?: { name: string; browser_download_url: string }[];
}

type InstallPhase = 'idle' | 'downloading' | 'permission' | 'installing' | 'failed';

declare global {
  interface Window {
    /** Called by the Android shell while it downloads and installs an update. */
    elnoraUpdate?: (phase: InstallPhase, percent: number) => void;
  }
}

const INSTALL_NOTES: Partial<Record<InstallPhase, string>> = {
  permission: 'Allow Elnora to install apps, come back, then tap Update now.',
  installing: 'Confirm the update in the Android window. Your tests stay on your phone.',
  failed: 'The update could not be downloaded. Try again, or open the release page.',
};

type CheckState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'latest'; release: ReleaseInfo; checkedAt: string }
  | { status: 'update'; release: ReleaseInfo; checkedAt: string }
  | { status: 'error' };

const CURRENT_BUILD_CODE = Number(import.meta.env.VITE_ANDROID_VERSION_CODE || 0);

const CHANGELOG = [
  { version: '1.0.12', date: 'Dec 26, 2026', changes: ['Cleaner drawing toolbar and an in-app colour picker'] },
  { version: '1.0.11', date: 'Dec 26, 2026', changes: ['New highlighter and shape tools, paper styles and more ink colours; scrollbar on the review page; hourglass icon'] },
  { version: '1.0.10', date: 'Dec 26, 2026', changes: ['The white Christmas bulbs now hang from the wire'] },
  { version: '1.0.9', date: 'Dec 26, 2026', changes: ['Leaving large tomes is much faster', 'The Christmas theme no longer keeps the phone busy in the background'] },
  { version: '1.0.8', date: 'Dec 26, 2026', changes: ['Cleaner candy cane logo and a better fitting Santa hat', 'In-app updates download correctly again'] },
  { version: '1.0.7', date: 'Dec 25, 2026', changes: ['Large tomes scroll without lag'] },
  { version: '1.0.6', date: 'Dec 25, 2026', changes: ['Christmas update with the Yuletide theme'] },
  { version: '1.0.3', date: 'Dec 25, 2026', changes: ['Download and install updates without leaving Elnora'] },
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

  const [install, setInstall] = useState<{ phase: InstallPhase; percent: number }>({ phase: 'idle', percent: 0 });

  useEffect(() => {
    window.elnoraUpdate = (phase, percent) => setInstall({ phase, percent });
    return () => { delete window.elnoraUpdate; };
  }, []);

  const checkForUpdates = async () => {
    setState({ status: 'checking' });
    try {
      const response = await fetch('https://api.github.com/repos/GrollynTroll/Elnora/releases/latest', {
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

  const installUpdate = (release: ReleaseInfo) => {
    const apk = release.assets?.find((asset) => asset.name.endsWith('.apk'))?.browser_download_url;
    const native = window.ElnoraNative;
    if (apk && native?.installUpdate) {
      setInstall({ phase: 'downloading', percent: 0 });
      native.installUpdate(apk);
    } else {
      openRelease(release.html_url);
    }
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
          : 'Version 1.0.12';
  const subtitle = isChecking
    ? 'Checking the latest Elnora release on GitHub.'
    : hasUpdate
      ? 'Build ' + (release ? releaseBuildCode(release.tag_name) : '') + ' is ready to install.'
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
          {install.phase === 'downloading' ? (
            <button className="update-button" type="button" disabled>
              <Download size={17} /> Downloading {install.percent}%
            </button>
          ) : hasUpdate && release ? (
            <button className="update-button" type="button" onClick={() => installUpdate(release)}>
              <Download size={17} /> Update now
            </button>
          ) : (
            <button className="update-button" type="button" disabled={isChecking} onClick={() => void checkForUpdates()}>
              <RefreshCw size={17} /> {isChecking ? 'Checking…' : state.status === 'error' ? 'Try again' : isLatest ? 'Check again' : 'Check for updates'}
            </button>
          )}
          {INSTALL_NOTES[install.phase] && <small className="update-build" role="status">{INSTALL_NOTES[install.phase]}</small>}
          {install.phase === 'failed' && release && (
            <button className="update-link" type="button" onClick={() => openRelease(release.html_url)}>
              Open release page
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
                {entry.version === '1.0.3' && <em>CURRENT</em>}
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
