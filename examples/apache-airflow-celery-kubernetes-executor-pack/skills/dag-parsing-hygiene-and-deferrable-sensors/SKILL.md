---
name: dag-parsing-hygiene-and-deferrable-sensors
description: Stop scheduler CPU saturation and free worker slots held by polling sensors.
---
# Zero-IO Top-Level DAG Parsing & Deferrable Triggerers

## Operational Guidance
- Keep top-level Airflow DAG files strictly free of database queries, HTTP calls, or heavy imports; move dynamic lookups inside task execution or Datasets.
- Replace poking Sensors with async Deferrable Operators backed by Airflow Triggerer processes to free hundreds of worker slots.
