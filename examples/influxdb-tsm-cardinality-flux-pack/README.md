# InfluxDB Series Cardinality Limits, Shard Group Durations & Retention Policies Knowledge Pack

Time-series database engineering for InfluxDB tag-vs-field schema design, shard duration sizing, line-protocol batching, and downsampling tasks.

## Included Skills
- `influxdb-series-cardinality-and-schema` - Tag vs Field Discipline, Avoiding High-Cardinality Tags & TSI Memory Limits
- `influxdb-shard-duration-and-retention` - Shard Group Duration Sizing, Bucket Retention & Automated Downsampling
- `influxdb-batch-writes-and-query-bounds` - Line Protocol Batching, Gzip Compression & Bounded Time-Range Queries

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 4b2f90a0edb8c95a0b50ad799ef88f11ade9802af8f401ef5b9ebadd04fe9aec`)
- Verified `stateRoot`: `sha256-49f40f706a3a016156a6bacafe0bea9375268f78220c617b9d75cc10a74b6a44`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/influxdb-tsm-cardinality-flux-pack/build.mjs
node examples/influxdb-tsm-cardinality-flux-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
