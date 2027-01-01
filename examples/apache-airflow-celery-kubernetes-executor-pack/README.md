# Apache Airflow Production Scheduler HA, KubernetesExecutor & DB Pruning Pack

Original Apache-2.0 engineering runbook covering Airflow multi-scheduler locking, DAG parse-time hygiene, metadata DB cleanup, and Deferrable Operators.

## Included Skills
- `dag-parsing-hygiene-and-deferrable-sensors` - Zero-IO Top-Level DAG Parsing & Deferrable Triggerers
- `metadata-db-hygiene-and-executor-isolation` - Metadata DB Table Pruning & KubernetesExecutor Pod Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 85cdaf510f83793be6c2b7d82720711de63bdce5bfe299eb47906b5dc9a98411`)
- Verified `stateRoot`: `sha256-b2536b6b5e214b7070bdbe19f929cac208a82d91b7938f5ff25e37c0e1c580fd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-airflow-celery-kubernetes-executor-pack/build.mjs
node examples/apache-airflow-celery-kubernetes-executor-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
