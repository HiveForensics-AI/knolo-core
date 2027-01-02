---
name: redshift-serverless-rpu-and-wlm-isolation
description: Protect Amazon Redshift budgets and SLA dashboards with Serverless RPU usage limits, Auto WLM priority queues, and Query Monitoring Rules (QMR) aborts.
---
# Workload Isolation & Cost Caps

## Cost & Concurrency Controls
- On **Redshift Serverless**, always configure `maxCapacity` RPU caps **plus** hard daily/weekly **Usage Limits** (`RPU-hours` with `alert` at 70% and `deactivate`/`log` guardrails) so a runaway Cartesian join cannot burn thousands of dollars overnight.
- On Provisioned clusters, use **Auto WLM** with separate priority queues (`etl_high`, `bi_normal`, `adhoc_low`) and attach **Query Monitoring Rules (QMR)** that automatically abort ad-hoc queries exceeding `query_execution_time > 300s` or `nested_loop_join_row_count > 1e8`.
- Enable **Short Query Acceleration (SQA)** and Result Caching so sub-second BI queries never queue behind heavy ETL builds.
