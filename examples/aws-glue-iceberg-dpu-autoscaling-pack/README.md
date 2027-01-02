# AWS Glue Job Bookmarks, Worker Auto-Scaling & Glue Data Catalog Table Governance Knowledge Pack

Serverless AWS ETL engineering for Glue 4.0/5.0 auto-scaling DPUs, Job Bookmarks incremental state, Iceberg/Delta catalog tables, and eliminating expensive Glue Crawlers.

## Included Skills
- `glue-autoscaling-dpu-and-flex-execution` - Glue Auto-Scaling Max Workers, Flex Execution Cost Savings & Right Worker Types
- `glue-job-bookmarks-and-crawler-hygiene` - Job Bookmarks Incremental Processing, Replacing Recurring Crawlers with Explicit DDL & Grouping
- `glue-spark-ui-metrics-and-vpc-endpoints` - Continuous Logging, Spark UI Event Logs, Lake Formation RBAC & S3 Gateway Endpoints

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fbd7621a655e1e28a215a354c9b62d2b5f1deec0c880a62550218ae434b2e34f`)
- Verified `stateRoot`: `sha256-942745b09e4a91db1765bb787aa9ea6b93b2f66e6af7aa17fd978f7b40ad24f4`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-glue-iceberg-dpu-autoscaling-pack/build.mjs
node examples/aws-glue-iceberg-dpu-autoscaling-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
