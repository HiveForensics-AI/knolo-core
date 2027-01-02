# Apache Doris Inverted Indexes & Semi-Structured Variant Columns

## Operational Rules
- Add inverted indexes with explicit `parser = "unicode"` or `parser = "english"` on log message columns and disable tokenization (`USING INVERTED` without parser) for exact-match IDs and trace hashes.
- Use the `VARIANT` column type for semi-structured event payloads so frequently queried subpaths are automatically extracted into typed subcolumns without schema migrations.
- Keep index storage decoupled from hot RAM budgets by enabling page cache sizing and monitoring `inverted_index_searcher_cache` hit ratios.
- Verify predicate pushdown with `EXPLAIN` or query profiles to confirm `RowsInvertedIndexFiltered` eliminates the bulk of scanned segments.

## Verification Checklist
- Inspect query profile counters for `InvertedIndexFilterTime` and `RowsInvertedIndexFiltered` on representative log searches.
- Confirm schema evolution on `VARIANT` columns stays within subcolumn count limits.\n