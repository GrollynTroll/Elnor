import { OPTION_COUNTS } from './model';

export interface AppSettings {
  calmMode: boolean;
  groupByFives: boolean;
  defaultOptionCount: number;
}

const STORAGE_KEY = 'elnora.settings.v1';

export const DEFAULT_SETTINGS: AppSettings = {
  calmMode: false,
  groupByFives: true,
  defaultOptionCount: 4,
};

export function readAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const value = JSON.parse(raw) as Partial<AppSettings>;
    return {
      calmMode: typeof value.calmMode === 'boolean' ? value.calmMode : DEFAULT_SETTINGS.calmMode,
      groupByFives: typeof value.groupByFives === 'boolean' ? value.groupByFives : DEFAULT_SETTINGS.groupByFives,
      defaultOptionCount: OPTION_COUNTS.includes(value.defaultOptionCount as (typeof OPTION_COUNTS)[number])
        ? value.defaultOptionCount as number
        : DEFAULT_SETTINGS.defaultOptionCount,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveAppSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Settings remain available in memory when browser storage is unavailable.
  }
}

const LIBRARY_VIEW_KEY = 'elnora.library.view.v1';

/** Which library folder was last open: 'all', 'library' (unfiled) or a tome folder id. */
export function readLibraryView(): string {
  try {
    return localStorage.getItem(LIBRARY_VIEW_KEY) || 'all';
  } catch {
    return 'all';
  }
}

export function saveLibraryView(view: string): void {
  try {
    localStorage.setItem(LIBRARY_VIEW_KEY, view);
  } catch {
    // The selection simply is not remembered when storage is unavailable.
  }
}
