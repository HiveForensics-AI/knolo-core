# AWS Athena Partition Projection, Columnar CTAS/Iceberg & Workgroup Scan Caps Knowledge Pack

Serverless SQL analytics optimization on AWS Athena covering Parquet/Zstd conversion, Partition Projection eliminating Glue crawlers, and Workgroup bytes-scanned limits.

## Included Skills
- `athena-columnar-parquet-and-partition-projection` - Parquet + Zstd Conversion, Partition Projection Over MSCK REPAIR & File Sizing
- `athena-workgroup-scan-caps-and-caching` - Per-Query BytesScannedCutoffPerQuery Limits, Query Result Reuse & S3 Lifecycle Cleanup
- `athena-iceberg-compaction-and-query-tuning` - Athena Iceberg OPTIMIZE/VACUUM Maintenance, Join Ordering & Avoiding ORDER BY Without LIMIT

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2cbf9c3af8d68ab9443129568a5860ed2ad53d01804ad02ff7b1c8a3a868fa33`)
- Verified `stateRoot`: `sha256-38e08f554c1892f2a966e852564b39ccec07c776b4e1c6d0aa5b7eb0e38fc1f7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-athena-partition-projection-ctas-pack/build.mjs
node examples/aws-athena-partition-projection-ctas-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
