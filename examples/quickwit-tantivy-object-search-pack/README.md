# Quickwit Split-Based Object-Storage Search, Tantivy Indexing & Distributed Query Routing Knowledge Pack

Original Apache-2.0 engineering runbook covering Quickwit stateless searchers on S3, Tantivy doc-mapping fast fields, and merge-policy split sizing.

## Included Skills
- `tantivy-doc-mapping-and-fast-fields` - Tantivy Doc Mapping, Fast Fields & Split Timestamp Pruning
- `split-merge-policy-and-s3-requests` - Split Sizing, Merge Policies & Object-Storage Request Economy
- `stateless-searcher-caches-and-affinity` - Stateless Searcher Split Caching & Rendezvous Locality

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 39133f9d77fcd904b042487bc18ed5a510942524668ec99eb0d7d1dcfc22d3ad`)
- Verified `stateRoot`: `sha256-f79be528bc2dd03c42c1060b1d050fd2afe017910497dfb33c28c8c5eaf42450`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/quickwit-tantivy-object-search-pack/build.mjs
node examples/quickwit-tantivy-object-search-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
