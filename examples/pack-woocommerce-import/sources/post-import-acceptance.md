# Post-import acceptance checks

An import is finished when the store can account for the file, not
when the importer exits with code zero.

## Reconcile the counts

- Products in the store after the run, minus products before the run,
  must equal the number of created rows the importer reported.
- Every SKU in the file is in exactly one end state: created,
  updated, unchanged, or failed with a recorded reason. The four
  counts sum to the file row count.
- The GTIN buckets from preflight (ok, missing, bad) still sum to
  the row count, and no bad GTIN reached the store.

## Spot-check by hand

- Pick a small sample across the file (first row, a middle row, the
  last row, and one row from each GTIN bucket) and open those
  products in the store. Name, price, stock, and GTIN must match the
  file exactly.
- Check one product with no GTIN: the store field must be empty, not
  zero, not a placeholder.

## Rollback readiness

- Before importing into a live store, take a backup or export the
  current catalog. Acceptance includes knowing how to undo the run.
- If acceptance fails, fix the file or the importer and re-run; the
  resumable done-list keeps the retry from duplicating the rows that
  already landed.
