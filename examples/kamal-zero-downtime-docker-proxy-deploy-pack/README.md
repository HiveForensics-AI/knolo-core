# Kamal Zero-Downtime Docker Deployments, kamal-proxy TLS & Accessory Lifecycle Operations Knowledge Pack

Original Apache-2.0 engineering runbook covering Kamal config/deploy.yml multi-role servers, kamal-proxy health-checked cutovers, .kamal/secrets hygiene, and rollback drills.

## Included Skills
- `kamal-proxy-healthchecks-and-drain` - Zero-Downtime kamal-proxy Health Checks & Graceful Draining
- `secrets-adapter-and-multi-destination` - Dynamic Secret Fetching & Staging/Prod Destination Files
- `accessories-hooks-and-instant-rollback` - Accessory Isolation, Deploy Locks & Instant Rollbacks

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: facc738e5270afc620d2d74418ddefa289746a503d8c4c6347fc2ce448d1cc15`)
- Verified `stateRoot`: `sha256-dcf884625625adaf7745b2c7b55284e3658083744226cb22dbdc9f678cf9c811`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kamal-zero-downtime-docker-proxy-deploy-pack/build.mjs
node examples/kamal-zero-downtime-docker-proxy-deploy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
