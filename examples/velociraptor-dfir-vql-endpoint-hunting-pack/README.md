# Velociraptor DFIR Endpoint Visibility, Safe VQL Artifact Hunts, Server Clustering & RBAC Knowledge Pack

Original Apache-2.0 engineering runbook covering Velociraptor VQL hunt resource throttling, client mTLS certs, S3 datastore retention, and least-privilege analyst RBAC.

## Included Skills
- `throttled-vql-hunts-and-staging-testing` - Resource-Throttled VQL Hunts & Canary Artifact Validation
- `client-mtls-and-least-privilege-rbac` - Analyst RBAC Separation & Client mTLS Certificate Hygiene
- `frontend-scaling-and-datastore-retention` - Datastore Retention Pruning & Forensically Sound Evidence Exports

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: ea8f907182f9c0573f8e2c56bad35a85aa151830793eb080fd19bae2ea7cfb2e`)
- Verified `stateRoot`: `sha256-f0342ab8ead7bfe0994d4bdc977e5ccac67d2b83b657c72de931bc533903baf5`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/velociraptor-dfir-vql-endpoint-hunting-pack/build.mjs
node examples/velociraptor-dfir-vql-endpoint-hunting-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
