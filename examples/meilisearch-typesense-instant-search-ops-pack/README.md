# Meilisearch & Typesense Instant Search Indexing, Synonyms & Zero-Downtime Swap Pack

Original Apache-2.0 engineering runbook covering Meilisearch atomic index swaps, filterableAttributes sizing, Typesense Raft HA, and LMDB disk headroom.

## Included Skills
- `index-swaps-and-searchable-attribute-trimming` - Atomic Index Swaps & Minimal Searchable/Filterable Schemas
- `lmdb-disk-headroom-and-batch-ingestion` - LMDB Disk Headroom & Batched Document Ingestion

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: eb29621be1ebe07f16adf3dd2e1b1a7e6503d86efdb6bd203bf55f8333e979b9`)
- Verified `stateRoot`: `sha256-4e7ba420908ce57f17246a6c4f7fec709ad72ae68786b4f6297b04df74ffc442`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/meilisearch-typesense-instant-search-ops-pack/build.mjs
node examples/meilisearch-typesense-instant-search-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
