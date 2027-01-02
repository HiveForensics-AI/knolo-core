# Apache Hudi CoW vs MoR Tables, Async Compaction & Concurrency Control Knowledge Pack

Lakehouse operations for Apache Hudi Copy-on-Write vs Merge-on-Read table selection, async compaction/clustering, timeline cleaning, and OCC multi-writer locking.

## Included Skills
- `hudi-cow-vs-mor-and-index-choice` - Choosing CoW vs MoR Tables, Bucket/Record-Level Indexes & Small-File Sizing
- `hudi-async-compaction-clustering-and-clean` - Async MoR Compaction, Z-Order/Hilbert Clustering & Cleaner Retention Policies
- `hudi-occ-multi-writer-and-metadata-table` - Optimistic Concurrency Control (OCC) Lock Providers & Metadata Table Safety

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6041821c301c1cfb8032463cf66771c8bc20465ac4abc867cf4539520ffdadde`)
- Verified `stateRoot`: `sha256-389a527e2ab49fcaf8db4437d480a9c3ec30138eb09c458de300bb97f51c5277`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-hudi-cow-mor-compaction-pack/build.mjs
node examples/apache-hudi-cow-mor-compaction-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
