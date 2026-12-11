# scheduling

Books, reschedules and cancels technician appointments.

## Rules
- Every change to an appointment goes through `BookingService`. Route handlers
  in `src/routes/` validate the request shape and call the service; they never
  write to storage.
- Status changes go through `transition()` in `src/status/transitions.ts`, which
  also records the change in the status event log. Don't set `status` directly.
- `completed -> completed` is allowed on purpose (FO-398: the technician app
  resends "completed" after offline sync). Don't "fix" it.
- After any change to a technician's appointments, call
  `calendar.invalidate(technicianId)`, or bookings can be checked against a
  stale cached calendar.
- Use `overlaps()` in `src/booking/overlap.ts` for clash checks. Ranges that
  only touch (one ends at 10:00, the next starts at 10:00) do not overlap.
- Timestamps are UTC ISO 8601 strings everywhere. Only `src/format/time.ts`
  converts them to the customer's local time.
- Never call `new Date()` / `Date.now()` for "now" in service code; use the
  injected `Clock`.

## Storage
- Production uses a Postgres repository that lives in the deploy repo, not
  here. Only the in-memory implementations are in this service.
- Schema changes need a new numbered file in `migrations/` with `-- up` and
  `-- down` sections. Never edit an existing migration.

## Config
- Settings come from env vars, read in `src/config.ts`. Add new ones there
  with a default, and list them in `.env.example`.

## Tests
- Run `pnpm test` and `pnpm typecheck` from this folder.
- Tests never use the system clock. Use `frozenClock()` from
  `test/helpers/frozenTime.ts`, or `setup()` from `test/helpers/setup.ts`,
  which freezes time at 2026-10-01 08:00 UTC. `visit()` creates a booking on
  2026-10-05, inside the default 60-day booking window.
