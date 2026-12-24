export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours ? hours + ':' + pad(minutes) + ':' + pad(seconds) : minutes + ':' + pad(seconds);
}

export function formatTimeLimit(totalSeconds: number): string {
  return Math.round(totalSeconds / 60) + ' min';
}

export function isHourglassExpired(endAt: number | null | undefined, now: number): boolean {
  return typeof endAt === 'number' && endAt > 0 && endAt <= now;
}
