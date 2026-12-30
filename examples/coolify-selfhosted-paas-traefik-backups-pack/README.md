# Coolify Self-Hosted PaaS Server Isolation, Traefik Proxy Hardening & Scheduled Database Backups Knowledge Pack

Original Apache-2.0 engineering runbook covering Coolify control-plane vs worker server separation, SSH deploy-key scoping, S3 automated DB backups, and resource limits.

## Included Skills
- `control-plane-and-workload-separation` - Control-Plane vs Workload Server Isolation & SSH Hardening
- `container-resource-limits-and-healthchecks` - Explicit Container Limits, Healthchecks & Build Offloading
- `s3-database-backups-and-disk-pruning` - Automated S3 Database Backups & Disk-Usage Guardrails

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 460005f94f9806450297732c5c5bb8e33b70877d6763c146f704831c03725c1f`)
- Verified `stateRoot`: `sha256-e575baf28a080fd3432110fcad37b3407d5800afa0e768783648a857f598be63`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/coolify-selfhosted-paas-traefik-backups-pack/build.mjs
node examples/coolify-selfhosted-paas-traefik-backups-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
