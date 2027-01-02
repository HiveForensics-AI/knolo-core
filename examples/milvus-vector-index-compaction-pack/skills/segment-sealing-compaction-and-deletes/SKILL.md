# Growing vs Sealed Segments & Compaction Hygiene

## Managing SealedSegmentCompaction
Milvus ingests fresh vectors into unindexed growing segments (brute-force scanned) until they hit size/time thresholds and transition into indexed sealed segments.
- Avoid issuing thousands of tiny single-row `flush()` calls; explicit flushes create fragmented tiny sealed segments that degrade search throughput until `SealedSegmentCompaction` merges them.
- Batch upserts in chunks of 500–2,000 entities and let automatic flush + background compaction maintain balanced 512 MB–1 GB sealed segments.
- Remember deletes write tombstone bitmaps rather than immediately freeing RAM; schedule periodic compaction and verify deleted-row ratios stay below 20% to preserve index quality.\n