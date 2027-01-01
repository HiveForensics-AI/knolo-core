---
name: metadata-db-hygiene-and-executor-isolation
description: Keep scheduler heartbeat loops fast over multi-year DAG histories.
---
# Metadata DB Table Pruning & KubernetesExecutor Pod Limits

## Operational Guidance
- Schedule airflow db clean to archive and purge old task_instance, xcom, and dag_run rows while running PgBouncer in front of PostgreSQL.
- Run at least two Airflow Schedulers on PostgreSQL 13+ (SKIP LOCKED) and enforce pod CPU/memory limits in KubernetesExecutor pod_template_file.
