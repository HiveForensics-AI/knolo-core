# AWS EMR Serverless Pre-Initialized Capacity, Shuffle Storage & Spark UI History Knowledge Pack

Serverless Spark/Hive operations on AWS EMR Serverless covering pre-initialized worker pools, dynamic allocation caps, S3 shuffle/disk sizing, and FinOps guardrails.

## Included Skills
- `emr-serverless-capacity-and-autostop` - Pre-Initialized Capacity Only for SLA Jobs, MaxCapacity Ceilings & Idle Auto-Stop
- `emr-serverless-shuffle-disk-and-aqe` - Right-Sizing Worker Disk for Shuffles, Spark AQE & Dynamic Allocation Bounds
- `emr-serverless-logs-iam-and-vpc` - S3 Monitoring Logs for Spark UI, Per-Job Execution Roles & Private VPC S3 Endpoints

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c2fd6a9201884727c84e2cc50d7ae58b50a6d139a88697101b1e0e1790a4f970`)
- Verified `stateRoot`: `sha256-75853d45335fe23e09800c24220fa01ca6623c917a43504f528bb9472807e0b2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-emr-serverless-spark-spot-pack/build.mjs
node examples/aws-emr-serverless-spark-spot-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
