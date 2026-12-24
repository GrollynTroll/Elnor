import { describe, expect, it } from 'vitest';
import { formatClock, formatTimeLimit, isHourglassExpired } from '../src/hourglass';

describe('hourglass helpers', () => {
  it('formats minute and hour countdowns', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(59)).toBe('0:59');
    expect(formatClock(60)).toBe('1:00');
    expect(formatClock(3599)).toBe('59:59');
    expect(formatClock(3605)).toBe('1:00:05');
  });

  it('formats a configured duration in minutes', () => {
    expect(formatTimeLimit(900)).toBe('15 min');
    expect(formatTimeLimit(2700)).toBe('45 min');
  });

  it('only considers an end time at or before now expired', () => {
    expect(isHourglassExpired(null, 1000)).toBe(false);
    expect(isHourglassExpired(undefined, 1000)).toBe(false);
    expect(isHourglassExpired(1001, 1000)).toBe(false);
    expect(isHourglassExpired(1000, 1000)).toBe(true);
    expect(isHourglassExpired(999, 1000)).toBe(true);
  });
});
