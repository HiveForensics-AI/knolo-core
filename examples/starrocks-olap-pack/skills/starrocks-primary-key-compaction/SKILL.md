# StarRocks Primary Key Tables & Compaction Hygiene

## Operational Rules
- Size `bucket_num` so each tablet stays between 1 GB and 10 GB compressed; too many tiny tablets inflate FE metadata memory and delay publish transactions.
- Enable persistent primary-key index (`enable_persistent_index = true`) on NVMe storage whenever the key working set exceeds 40 percent of BE RAM so ingestion never triggers OOM kills.
- Keep partial-column updates in `column` mode only when modifying a small subset of wide columns; row mode avoids random column-file merges during compaction.
- Monitor `compaction_score` per partition and throttle bulk stream-load batches when scores exceed 100 to prevent read amplification.

## Verification Checklist
- Confirm `SHOW PROC '/dbs/<db>/<table_id>/partitions'` reports balanced tablet sizes with zero skewed buckets.
- Verify BE metrics `pk_index_l0_memory_bytes` and `tablet_max_compaction_score` stay below alert thresholds during peak ETL loads.\n