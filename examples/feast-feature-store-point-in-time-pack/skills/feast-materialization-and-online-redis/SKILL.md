---
name: feast-materialization-and-online-redis
description: Keep online inference features fresh and sub-10ms in Feast by running scheduled materialize-incremental jobs and sizing online Redis stores accurately.
---
# Online Store Materialization & Freshness

## Serving Operations
- Run `feast materialize-incremental <now>` on an orchestrated schedule (Airflow/Dagster/CronJob) aligned with upstream ETL completion rather than full historical `materialize` sweeps.
- Monitor online-store freshness lag (`now - max_materialized_event_ts`) and Redis memory/evictions—ensure the Feast online Redis uses `noeviction` or sized TTLs so hot entity features never silently vanish into `None` during inference.
- Use `FeatureService` objects to group exact model-version feature sets cleanly so deprecating unused features does not break active models.
