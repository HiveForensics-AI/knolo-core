# Resumable product import runs

A catalog import that cannot resume will eventually restart from zero
at the worst moment: after a timeout, a rate limit, or a dropped
connection partway through thousands of rows.

## Make every row idempotent

- Upsert by SKU, never by row position. Re-running the same file must
  converge to the same catalog instead of creating duplicates.
- A row that already matches the stored product is a no-op. Count
  no-ops separately from creates and updates so a resumed run reports
  honest progress.

## Persist progress outside the process

- Keep a done-list: the set of SKUs confirmed written, stored on disk
  and flushed after each batch, not held in memory. On restart, skip
  SKUs in the done-list and continue with the rest.
- Write the done-list atomically (write to a temp file, then rename)
  so a crash mid-write cannot corrupt the record of what finished.
- Record failures with the SKU and the error text. A failed row is
  retried on the next run; it is never silently dropped.

## Batch and back off

- Import in bounded batches (for example 100 rows) so one bad batch
  cannot stall the whole file, and so progress reporting has a
  natural checkpoint.
- On HTTP 403 or 429 from the store, back off and resume later
  instead of retrying in a tight loop. The done-list makes waiting
  safe.
- Stop conditions are explicit: the run ends when every row is either
  in the done-list or in the failure list with a recorded reason.
