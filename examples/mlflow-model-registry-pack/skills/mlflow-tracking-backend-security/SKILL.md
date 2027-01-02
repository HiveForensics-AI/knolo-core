# MLflow Tracking Backend Architecture & Artifact Security

## Operational Rules
- Back production MLflow tracking servers with managed PostgreSQL (never local SQLite files) and store artifacts in versioned, encrypted S3/GCS/Azure Blob buckets using proxied artifact access (`--serve-artifacts`) so training clients do not need broad bucket keys.
- Run MLflow behind an authenticated reverse proxy or MLflow's built-in auth middleware with TLS enforced; never expose an unauthenticated tracking server to shared or public networks.
- Log exact git commit SHAs, dataset digest hashes (`mlflow.log_input`), and locked Python requirements alongside hyperparameters on every training run for full auditability.
- Enforce retention policies on failed or experimental runs (`mlflow gc`) to prevent abandoned checkpoint artifacts from inflating object storage costs.

## Verification Checklist
- Confirm `--backend-store-uri` points to PostgreSQL and artifact roots use encrypted object storage.
- Verify unauthenticated HTTP requests to `/api/2.0/mlflow/experiments/search` are rejected.\n