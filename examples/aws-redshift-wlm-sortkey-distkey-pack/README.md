# AWS Redshift Serverless RPU Caps, DISTKEY/SORTKEY Hygiene & COPY Manifest Loads Knowledge Pack

Cloud data-warehouse engineering for Amazon Redshift Serverless RPU limits, automatic table optimization vs explicit DISTKEY/SORTKEY, S3 COPY manifests, and WLM queues.

## Included Skills
- `redshift-copy-manifests-and-table-design` - S3 Parquet COPY Manifests Over INSERTs, DISTKEY Join Co-Location & SORTKEY Pruning
- `redshift-serverless-rpu-and-wlm-isolation` - Redshift Serverless Max RPU & Usage Limits, WLM Query Monitoring Rules & Concurrency
- `redshift-vacuum-analyze-and-zero-etl` - Staging-Table Upsert Merge, Auto Vacuum/Analyze Verification & Redshift Spectrum Partitioning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 7af3fe33ced86b507a59dc0c6fe4766391b367dd50bf67becfc71c5eddde2bd0`)
- Verified `stateRoot`: `sha256-323966cbd7832cd21d6d3a7fc1ef76dd6d2c17b237346fb50dfeb8bfced3f4d8`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-redshift-wlm-sortkey-distkey-pack/build.mjs
node examples/aws-redshift-wlm-sortkey-distkey-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
