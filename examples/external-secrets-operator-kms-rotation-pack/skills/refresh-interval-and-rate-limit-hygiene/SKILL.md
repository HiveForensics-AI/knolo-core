# Refresh Intervals, API Rate Limits & Stale Secret Protection

## Avoiding Provider Throttling
- Never set `refreshInterval: 10s` across hundreds of `ExternalSecret` objects; high-frequency polling trips AWS/GCP Secrets Manager API throttling and drives surprise billing. Use `1h`–`6h` for standard credentials and trigger immediate syncs via webhook push or annotation bumps during emergency rotation.
- Configure `creationPolicy: Owner` with `deletionPolicy: Retain` on critical database credentials so accidental deletion of an `ExternalSecret` manifest in GitOps does not immediately wipe the live Kubernetes Secret and crash running pods.
- Monitor `externalsecret_sync_calls_error` and `externalsecret_status_condition{condition="Ready",status="False"}` so broken IAM permissions or missing upstream keys alert before credentials expire.\n