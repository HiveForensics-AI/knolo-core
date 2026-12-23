# Deterministic Backfills & Partition Overwrites

## Safe Re-Runs Without Duplicates
- Parameterize every SQL/ETL task using Airflow's logical interval (`{{ data_interval_start }}` / `{{ data_interval_end }}`), never `datetime.now()` or `CURRENT_DATE`.
- Write outputs using atomic partition overwrite (`DELETE WHERE dt = ...; INSERT ...` inside one transaction, or stage-and-swap) so retrying a failed task or running `airflow dags backfill` produces identical target rows.
- Set `catchup=False` explicitly on operational DAGs unless historical catchup is intentional, and configure `max_active_runs=1` on stateful sequential pipelines.\n