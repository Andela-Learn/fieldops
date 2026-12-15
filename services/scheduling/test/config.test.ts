import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.ts';

describe('loadConfig', () => {
  it('uses the defaults when nothing is set', () => {
    expect(loadConfig({})).toEqual({ calendarCacheSeconds: 300, maxBookingDaysAhead: 60 });
  });

  it('treats an empty value as unset', () => {
    expect(loadConfig({ CALENDAR_CACHE_SECONDS: '' }).calendarCacheSeconds).toBe(300);
  });

  it('reads whole numbers, including 0', () => {
    const config = loadConfig({ CALENDAR_CACHE_SECONDS: '0', MAX_BOOKING_DAYS_AHEAD: '14' });
    expect(config).toEqual({ calendarCacheSeconds: 0, maxBookingDaysAhead: 14 });
  });

  it.each(['abc', '-1'])('rejects %j, naming the variable', (raw) => {
    expect(() => loadConfig({ MAX_BOOKING_DAYS_AHEAD: raw })).toThrow(/MAX_BOOKING_DAYS_AHEAD/);
  });
});
