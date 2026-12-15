import { describe, expect, it } from 'vitest';
import { createAppointmentRoutes } from '../src/routes/appointments.ts';
import { setup, visit } from './helpers/setup.ts';

function routes() {
  const { service } = setup();
  return createAppointmentRoutes(service);
}

describe('appointment routes', () => {
  it('books and adds the start time in the customer\'s time zone', () => {
    const response = routes()['POST /appointments'](visit('tech-1', '09:00', '10:00'));
    expect(response.status).toBe('scheduled');
    expect(response.startsAt).toBe('2026-10-05T09:00:00.000Z');
    expect(response.startsAtLocal).toBe('Mon, Oct 5, 4:00 AM');
  });

  it('reschedules and returns the new local start time', () => {
    const api = routes();
    const booked = api['POST /appointments'](visit('tech-1', '09:00', '10:00'));
    const moved = api['POST /appointments/:id/reschedule'](booked.id, {
      startsAt: '2026-10-05T14:00:00.000Z',
      endsAt: '2026-10-05T15:00:00.000Z',
    });
    expect(moved.startsAtLocal).toBe('Mon, Oct 5, 9:00 AM');
  });

  it('cancels', () => {
    const api = routes();
    const booked = api['POST /appointments'](visit('tech-1', '09:00', '10:00'));
    expect(api['POST /appointments/:id/cancel'](booked.id).status).toBe('cancelled');
  });
});
