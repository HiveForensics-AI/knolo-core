# Timestamp Precision, INT96 Deprecation & Logical Types

## Avoid Legacy INT96 Timestamps
`INT96` timestamps (historically emitted by Spark/Impala) carry no timezone semantics and are deprecated in the Parquet specification. Always emit `INT64` with explicit `LogicalType::Timestamp(isAdjustedToUTC, unit)`:
- Set `isAdjustedToUTC = true` for instant/event timestamps (stored in UTC epochs).
- Set `isAdjustedToUTC = false` only for local civil wall-clock dates/times where timezone conversion is invalid.

## Precision Pitfalls
- Spark defaults to microsecond (`MICROS`), while Pandas/Arrow/Go often emit nanosecond (`NANOS`). Nanosecond `INT64` overflows after year 2262 and is rejected by older Hive/Spark/BigQuery readers; standardize warehouse tables on `TIMESTAMP(MICROS, isAdjustedToUTC=true)`.
- Store financial amounts as `DECIMAL(precision, scale)` backed by `FIXED_LEN_BYTE_ARRAY` or `INT64`, never binary `FLOAT`/`DOUBLE`.
