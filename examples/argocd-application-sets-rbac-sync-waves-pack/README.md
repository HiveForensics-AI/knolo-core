# CNCF Argo CD ApplicationSets, AppProject Isolation, Sync Waves & SSO Pack

Original Apache-2.0 engineering runbook covering Argo CD AppProject blast-radius guards, Progressive Syncs, Server-Side Apply for large CRDs, and Redis HA.

## Included Skills
- `appproject-isolation-and-server-side-apply` - AppProject Least-Privilege Boundaries & Server-Side Apply
- `sync-waves-and-controller-sharding` - Deterministic Sync Waves & Controller Sharding at Scale

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: beabd8aa31830a3e8091aac47bb52af53b576ea9ca78a800e74af978aeb7801c`)
- Verified `stateRoot`: `sha256-a17b24cff8904788773743338b5baa4c2ccc503cce4d79473f0c3543f725818c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/argocd-application-sets-rbac-sync-waves-pack/build.mjs
node examples/argocd-application-sets-rbac-sync-waves-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
