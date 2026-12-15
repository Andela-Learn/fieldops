import { describe, expect, it, vi } from 'vitest';
import { CalendarCache } from '../src/calendar/CalendarCache.ts';
import { InMemoryAppointmentRepository } from '../src/db/AppointmentRepository.ts';
import { frozenClock } from './helpers/frozenTime.ts';

function cacheWithTtl(ttlSeconds: number) {
  const repo = new InMemoryAppointmentRepository();
  const load = vi.spyOn(repo, 'listForTechnician');
  const clock = frozenClock('2026-10-01T08:00:00Z');
  const cache = new CalendarCache(repo, clock, ttlSeconds);
  return { cache, load, clock };
}

describe('CalendarCache', () => {
  it('serves repeat reads from the cache within the TTL', () => {
    const { cache, load, clock } = cacheWithTtl(300);
    cache.appointmentsFor('tech-1');
    clock.advanceMinutes(4);
    cache.appointmentsFor('tech-1');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reloads once the TTL has passed', () => {
    const { cache, load, clock } = cacheWithTtl(300);
    cache.appointmentsFor('tech-1');
    clock.advanceMinutes(5);
    cache.appointmentsFor('tech-1');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('reloads after invalidate, for that technician only', () => {
    const { cache, load } = cacheWithTtl(300);
    cache.appointmentsFor('tech-1');
    cache.appointmentsFor('tech-2');
    cache.invalidate('tech-1');
    cache.appointmentsFor('tech-1');
    cache.appointmentsFor('tech-2');
    expect(load.mock.calls.map(([id]) => id)).toEqual(['tech-1', 'tech-2', 'tech-1']);
  });
});
