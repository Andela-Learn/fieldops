interface TimeRange {
  startsAt: string;
  endsAt: string;
}

/** True when the two ranges share any time. Touching ends do not overlap. */
export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(b.startsAt) < Date.parse(a.endsAt);
}

const MINUTE_MS = 60 * 1000;

/**
 * True when the two ranges overlap or sit closer together than the buffer, on
 * either side. A gap of exactly the buffer is allowed.
 */
export function conflictsWithBuffer(a: TimeRange, b: TimeRange, bufferMinutes: number): boolean {
  const buffer = bufferMinutes * MINUTE_MS;
  return (
    Date.parse(a.startsAt) < Date.parse(b.endsAt) + buffer &&
    Date.parse(b.startsAt) < Date.parse(a.endsAt) + buffer
  );
}
