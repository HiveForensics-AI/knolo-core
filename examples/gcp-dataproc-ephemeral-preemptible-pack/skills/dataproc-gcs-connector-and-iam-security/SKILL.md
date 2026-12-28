---
name: dataproc-gcs-connector-and-iam-security
description: Harden Dataproc clusters with internal-only IPs, least-privilege service accounts, and a central Persistent History Server reading GCS logs.
---
# Security & Persistent Spark History

## Operations & Security
- Launch clusters with `--no-address` (internal IP only, Private Google Access enabled), a dedicated least-privilege Service Account (not the default Compute Engine Editor SA), and CMEK encryption where required.
- Point `spark.eventLog.dir` on all ephemeral clusters to a shared GCS bucket watched by one lightweight **Persistent History Server (PHS)** so engineers can inspect Spark DAGs and skew after ephemeral clusters are deleted.
- Enable `spark.sql.adaptive.enabled=true` and avoid tiny GCS output files by coalescing/repartitioning before `write.parquet(...)`.
