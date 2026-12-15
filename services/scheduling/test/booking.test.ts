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

  describe("buffer between appointments", () => {
    it("accepts a booking more than 15 minutes after the previous ends", () => {
      const { service } = setup();
      service.book(visit("tech-1", "09:00", "10:00"));
      expect(service.book(visit("tech-1", "10:30", "11:30")).status).toBe("scheduled");
    });

    it("accepts a booking exactly 15 minutes after the previous ends", () => {
      const { service } = setup();
      service.book(visit("tech-1", "09:00", "10:00"));
      expect(service.book(visit("tech-1", "10:15", "11:15")).status).toBe("scheduled");
    });

    it("rejects a booking less than 15 minutes after the previous ends", () => {
      const { service } = setup();
      service.book(visit("tech-1", "09:00", "10:00"));
      expect(() => service.book(visit("tech-1", "10:14", "11:00"))).toThrow(BookingConflictError);
      expect(() => service.book(visit("tech-1", "10:00", "11:00"))).toThrow(BookingConflictError);
    });

    it("does not affect other technicians", () => {
      const { service } = setup();
      service.book(visit("tech-1", "09:00", "10:00"));
      expect(service.book(visit("tech-2", "10:00", "11:00")).technicianId).toBe("tech-2");
    });

    it("rejects a booking that ends less than 15 minutes before the next appointment", () => {
      const { service } = setup();
      service.book(visit("tech-1", "10:05", "11:00"));
      expect(() => service.book(visit("tech-1", "09:00", "10:00"))).toThrow(BookingConflictError);
    });

    it("accepts a booking that ends exactly 15 minutes before the next appointment", () => {
      const { service } = setup();
      service.book(visit("tech-1", "10:15", "11:00"));
      expect(service.book(visit("tech-1", "09:00", "10:00")).status).toBe("scheduled");
    });

    it("does not count a cancelled appointment that ends 5 minutes before as the previous one", () => {
      const { service } = setup();
      const first = service.book(visit("tech-1", "09:00", "10:00"));
      service.cancel(first.id);
      expect(service.book(visit("tech-1", "10:05", "11:00")).status).toBe("scheduled");
    });

    it("reads the buffer from BOOKING_BUFFER_MINUTES", () => {
      const { service } = setup({ BOOKING_BUFFER_MINUTES: "30" });
      service.book(visit("tech-1", "09:00", "10:00"));
      expect(() => service.book(visit("tech-1", "10:20", "11:20"))).toThrow(BookingConflictError);
    });

    it("defaults the buffer to 15 minutes", () => {
      expect(setup().config.bookingBufferMinutes).toBe(15);
    });
  });
});
