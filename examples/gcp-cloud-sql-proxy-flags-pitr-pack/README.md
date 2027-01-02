# Google Cloud SQL Auth Proxy, Regional HA Failover & Maintenance Window Discipline Knowledge Pack

Managed GCP PostgreSQL/MySQL operations for Cloud SQL Auth Proxy / Language Connectors, Regional HA failover testing, private IP isolation, and maintenance windows.

## Included Skills
- `cloud-sql-auth-proxy-and-private-ip` - Private IP + Cloud SQL Auth Proxy/Connectors, IAM DB Auth & Zero 0.0.0.0/0 Networks
- `cloud-sql-regional-ha-and-maintenance` - REGIONAL HA Failover Drills, Scheduled Maintenance Windows & Flag Restart Awareness
- `cloud-sql-pitr-storage-and-query-insights` - PITR Transaction Logs, Storage Auto-Increase Caps & Query Insights Bottleneck Triage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 961922bca4c1649fff293cedfe9c9a3c9e8e013f1a31cf00ec87638462c83a84`)
- Verified `stateRoot`: `sha256-22ad33403e56475b76c0490df79f6f71e441fe0d855688d41324079c2a12e410`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/gcp-cloud-sql-proxy-flags-pitr-pack/build.mjs
node examples/gcp-cloud-sql-proxy-flags-pitr-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
