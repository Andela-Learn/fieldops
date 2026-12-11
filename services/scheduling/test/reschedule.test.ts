import { describe, expect, it } from "vitest";
import {
  AppointmentNotFoundError,
  BookingConflictError,
  InvalidBookingError,
  InvalidTransitionError,
} from "../src/errors.ts";
import { setup, visit } from "./helpers/setup.ts";

describe("BookingService.reschedule", () => {
  it("moves an appointment to a free slot", () => {
    const { service, repo } = setup();
    const appointment = service.book(visit("tech-1", "09:00", "10:00"));
    const moved = service.reschedule(appointment.id, "2026-10-05T13:00:00.000Z", "2026-10-05T14:00:00.000Z");
    expect(repo.get(appointment.id)?.startsAt).toBe(moved.startsAt);
  });

  it("rejects a new time that overlaps another appointment", () => {
    const { service } = setup();
    service.book(visit("tech-1", "09:00", "10:00"));
    const later = service.book(visit("tech-1", "13:00", "14:00"));
    expect(() =>
      service.reschedule(later.id, "2026-10-05T09:30:00.000Z", "2026-10-05T10:30:00.000Z"),
    ).toThrow(BookingConflictError);
  });

  it("can move to a time that overlaps its own old slot", () => {
    const { service } = setup();
    const appointment = service.book(visit("tech-1", "09:00", "10:00"));
    const moved = service.reschedule(appointment.id, "2026-10-05T09:30:00.000Z", "2026-10-05T10:30:00.000Z");
    expect(moved.startsAt).toBe("2026-10-05T09:30:00.000Z");
  });

  it("can move right up against another appointment", () => {
    const { service } = setup();
    service.book(visit("tech-1", "09:00", "10:00"));
    const later = service.book(visit("tech-1", "13:00", "14:00"));
    expect(() =>
      service.reschedule(later.id, "2026-10-05T10:00:00.000Z", "2026-10-05T11:00:00.000Z"),
    ).not.toThrow();
  });

  it("frees the old slot for new bookings straight away", () => {
    const { service } = setup();
    const appointment = service.book(visit("tech-1", "09:00", "10:00"));
    // A rejected booking loads tech-1's calendar into the cache.
    expect(() => service.book(visit("tech-1", "09:30", "10:30"))).toThrow(BookingConflictError);
    service.reschedule(appointment.id, "2026-10-05T13:00:00.000Z", "2026-10-05T14:00:00.000Z");
    expect(service.book(visit("tech-1", "09:00", "10:00")).status).toBe("scheduled");
  });

  it("keeps the same technician and status", () => {
    const { service } = setup();
    const appointment = service.book(visit("tech-1", "09:00", "10:00"));
    const moved = service.reschedule(appointment.id, "2026-10-05T13:00:00.000Z", "2026-10-05T14:00:00.000Z");
    expect(moved).toMatchObject({ id: appointment.id, technicianId: "tech-1", status: "scheduled" });
  });

  it("rejects a new time in the past", () => {
    const { service } = setup();
    const appointment = service.book(visit("tech-1", "09:00", "10:00"));
    expect(() =>
      service.reschedule(appointment.id, "2026-09-30T09:00:00.000Z", "2026-09-30T10:00:00.000Z"),
    ).toThrow(InvalidBookingError);
  });

  it("rejects rescheduling a cancelled appointment", () => {
    const { service } = setup();
    const appointment = service.book(visit("tech-1", "09:00", "10:00"));
    service.cancel(appointment.id);
    expect(() =>
      service.reschedule(appointment.id, "2026-10-05T13:00:00.000Z", "2026-10-05T14:00:00.000Z"),
    ).toThrow(InvalidTransitionError);
  });

  it("rejects an unknown appointment", () => {
    const { service } = setup();
    expect(() =>
      service.reschedule("missing", "2026-10-05T13:00:00.000Z", "2026-10-05T14:00:00.000Z"),
    ).toThrow(AppointmentNotFoundError);
  });
});
