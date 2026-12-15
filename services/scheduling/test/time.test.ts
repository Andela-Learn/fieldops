import { describe, expect, it } from "vitest";
import { formatForCustomer } from "../src/format/time.ts";

describe("formatForCustomer", () => {
  it("shows a UTC time in the customer's time zone", () => {
    expect(formatForCustomer("2026-10-05T14:00:00.000Z", "America/Chicago")).toBe("Mon, Oct 5, 9:00 AM");
  });

  it("follows daylight saving time", () => {
    // Chicago is UTC-5 in October and UTC-6 in December.
    expect(formatForCustomer("2026-12-07T15:00:00.000Z", "America/Chicago")).toBe("Mon, Dec 7, 9:00 AM");
  });

  it("shows the customer's local date when it differs from the UTC date", () => {
    expect(formatForCustomer("2026-10-06T03:00:00.000Z", "America/Chicago")).toBe("Mon, Oct 5, 10:00 PM");
  });
});
