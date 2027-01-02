# Apache SolrCloud Shard Splitting, Soft/Hard Commits & Transaction Log Recovery Knowledge Pack

Production search operations handbook for Apache SolrCloud ZooKeeper ensemble health, autoSoftCommit/autoCommit tuning, and deep-pagination safety.

## Included Skills
- `solr-commit-strategy-and-tlog-bounds` - Hard autoCommit vs autoSoftCommit & Transaction Log Replay Limits
- `solr-deep-pagination-and-docvalues` - cursorMark Deep Pagination, DocValues Memory & FieldCache OOM Guards
- `solr-cloud-zookeeper-and-shard-sizing` - Dedicated ZooKeeper Quorum, Shard Sizing & TLOG/PULL Replica Topology

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f3b48bc0e0fee9be3ea9728aaf0d33fda7e277bcf9bd2cef1c3e20fe1203260a`)
- Verified `stateRoot`: `sha256-6666689e9c94ea5020f24256a4bdf4e22110b179bc0cb80905fca4cefcc5c4a5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/solr-cloud-shards-tlog-gc-pack/build.mjs
node examples/solr-cloud-shards-tlog-gc-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
