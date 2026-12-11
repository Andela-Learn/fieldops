import { describe, expect, it } from "vitest";
import { BookingConflictError, InvalidBookingError } from "../src/errors.ts";
import { setup, visit } from "./helpers/setup.ts";

describe("BookingService.book", () => {
  it("books a free slot as scheduled", () => {
    const { service, repo } = setup();
    const appointment = service.book(visit("tech-1", "09:00", "10:00"));
    expect(appointment.status).toBe("scheduled");
    expect(repo.get(appointment.id)).toEqual(appointment);
  });

  it("rejects a booking that overlaps the technician's appointment", () => {
    const { service } = setup();
    service.book(visit("tech-1", "09:00", "10:00"));
    expect(() => service.book(visit("tech-1", "09:30", "10:30"))).toThrow(BookingConflictError);
  });

  it("allows the same time for a different technician", () => {
    const { service } = setup();
    service.book(visit("tech-1", "09:00", "10:00"));
    expect(service.book(visit("tech-2", "09:00", "10:00")).technicianId).toBe("tech-2");
  });

  it("ignores cancelled appointments", () => {
    const { service } = setup();
    const first = service.book(visit("tech-1", "09:00", "10:00"));
    service.cancel(first.id);
    expect(service.book(visit("tech-1", "09:00", "10:00")).status).toBe("scheduled");
  });

  it("frees the slot as soon as an appointment is cancelled", () => {
    const { service } = setup();
    const first = service.book(visit("tech-1", "09:00", "10:00"));
    // A rejected booking loads tech-1's calendar into the cache.
    expect(() => service.book(visit("tech-1", "09:30", "10:30"))).toThrow(BookingConflictError);
    service.cancel(first.id);
    expect(service.book(visit("tech-1", "09:00", "10:00")).status).toBe("scheduled");
  });

  it("allows back-to-back appointments", () => {
    const { service } = setup();
    service.book(visit("tech-1", "09:00", "10:00"));
    expect(service.book(visit("tech-1", "10:00", "11:00")).status).toBe("scheduled");
  });

  it("names the clashing appointment in the conflict error", () => {
    const { service } = setup();
    const first = service.book(visit("tech-1", "09:00", "10:00"));
    try {
      service.book(visit("tech-1", "09:30", "10:30"));
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(BookingConflictError);
      expect((error as BookingConflictError).clashingAppointmentId).toBe(first.id);
    }
  });

  it("rejects a booking with zero length", () => {
    const { service } = setup();
    expect(() => service.book(visit("tech-1", "09:00", "09:00"))).toThrow(InvalidBookingError);
  });

  it("rejects timestamps that are not ISO 8601", () => {
    const { service } = setup();
    const request = { ...visit("tech-1", "09:00", "10:00"), startsAt: "next Monday" };
    expect(() => service.book(request)).toThrow(InvalidBookingError);
  });

  it("allows a booking that starts exactly at the end of the booking window", () => {
    // The clock is frozen at 2026-10-01 08:00 UTC, so 4 days ahead is 2026-10-05 08:00.
    const { service } = setup({ MAX_BOOKING_DAYS_AHEAD: "4" });
    expect(service.book(visit("tech-1", "08:00", "09:00")).status).toBe("scheduled");
    expect(() => service.book(visit("tech-1", "08:01", "09:00"))).toThrow(InvalidBookingError);
  });

  it("rejects a booking that ends before it starts", () => {
    const { service } = setup();
    expect(() => service.book(visit("tech-1", "10:00", "09:00"))).toThrow(InvalidBookingError);
  });

  it("rejects a booking in the past", () => {
    const { service } = setup();
    const request = { ...visit("tech-1", "09:00", "10:00"), startsAt: "2026-09-30T09:00:00.000Z" };
    expect(() => service.book(request)).toThrow(InvalidBookingError);
  });

  it("rejects a booking beyond the booking window", () => {
    const { service } = setup({ MAX_BOOKING_DAYS_AHEAD: "2" });
    expect(() => service.book(visit("tech-1", "09:00", "10:00"))).toThrow(InvalidBookingError);
  });
});
