# CNCF Clusternet Multi-Cluster Helm/Manifest Subscriptions, Socket Proxy & Localization Overrides Knowledge Pack

Original Apache-2.0 engineering runbook covering Clusternet parent-child Pull/Dual registration, Subscription/Localization CRDs, and secure kube-apiserver socket proxying.

## Included Skills
- `dual-mode-registration-and-socket-proxy` - Private Child-Cluster Registration & TLS Socket Proxy Hygiene
- `subscriptions-feeds-and-localization-overrides` - Declarative Helm Subscriptions & Localization Overrides
- `two-stage-canary-rollouts-and-status-sync` - Canary Cluster Rings & Fleet Sync Observability

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5893b9d041c20b8fbf82732df85111ee0a33164a394bb2452bfd2b078d7d08ad`)
- Verified `stateRoot`: `sha256-253b30c6522fb0b6bc39d6699e72a00808c7c6a39dab12b60176dea00bd39647`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/clusternet-multicluster-helm-subscriptions-pack/build.mjs
node examples/clusternet-multicluster-helm-subscriptions-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
