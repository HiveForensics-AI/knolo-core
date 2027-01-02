---
name: dataproc-ephemeral-clusters-and-serverless
description: Slash GCP Spark costs by replacing idle long-lived Dataproc clusters with ephemeral workflow-template clusters or Dataproc Serverless Batches.
---
# Ephemeral Dataproc & Serverless Spark

## Cluster Lifecycle
- Treat `dataproc` clusters as **ephemeral and stateless**: store all input/output data and Spark event logs in **Cloud Storage (GCS)** (never HDFS) and create/teardown clusters per workflow via **Dataproc Workflow Templates**, Airflow `DataprocCreateClusterOperator`, or **Dataproc Serverless** (`gcloud dataproc batches submit spark`) so you pay zero idle VM hours.
- Always configure `--max-idle=15m` (Scheduled Deletion) on every Dataproc cluster as a failsafe against leaked clusters from crashed orchestrators.
- Pin explicit Dataproc image versions (`2.2-debian12`) and bake Python/system packages into custom GCE images rather than running slow `pip install` initialization actions on every boot.
