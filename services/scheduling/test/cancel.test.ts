import { describe, expect, it } from 'vitest';
import { AppointmentNotFoundError, InvalidTransitionError } from '../src/errors.ts';
import { setup, visit } from './helpers/setup.ts';

describe('BookingService.cancel', () => {
  it('cancels a scheduled appointment and records the change', () => {
    const { service, repo, events } = setup();
    const appointment = service.book(visit('tech-1', '09:00', '10:00'));
    service.cancel(appointment.id);
    expect(repo.get(appointment.id)?.status).toBe('cancelled');
    expect(events.events).toEqual([
      {
        appointmentId: appointment.id,
        from: 'scheduled',
        to: 'cancelled',
        changedAt: '2026-10-01T08:00:00.000Z',
      },
    ]);
  });

  it('rejects cancelling twice, without recording a second change', () => {
    const { service, events } = setup();
    const appointment = service.book(visit('tech-1', '09:00', '10:00'));
    service.cancel(appointment.id);
    expect(() => service.cancel(appointment.id)).toThrow(InvalidTransitionError);
    expect(events.events).toHaveLength(1);
  });

  it('rejects an unknown appointment', () => {
    const { service } = setup();
    expect(() => service.cancel('missing')).toThrow(AppointmentNotFoundError);
  });
});
