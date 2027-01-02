# Parquet FieldIdBinding & Safe Column Evolution

## Name-Based vs FieldIdBinding Resolution
Legacy Parquet readers resolve columns by path name or ordinal position. Renaming a column or dropping and re-adding a column with the same name corrupts historical reads unless readers resolve columns via Parquet `field_id` metadata (required by Apache Iceberg and Delta column mapping).

## Safe vs Breaking Schema Changes
- **Safe (Backward & Forward Compatible):** Adding a new `OPTIONAL` (nullable) column or struct field with a fresh unique `field_id`; widening `INT32` to `INT64` or `FLOAT` to `DOUBLE` when the engine explicitly supports upcasting.
- **Breaking (Avoid In-Place):** Narrowing numeric types, changing `OPTIONAL` to `REQUIRED` on existing historical files, reusing a previously deleted `field_id`, or mutating `DECIMAL(p, s)` scale `s` without rewriting historical files.

## Audit Checklist
1. Confirm every Parquet writer assigns stable, monotonic `field_id` annotations on nested structs, lists, and map keys/values.
2. Verify schema registry tests read old files with the new schema and new files with the previous reader version.
