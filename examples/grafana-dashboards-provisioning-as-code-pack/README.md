# Grafana Provisioning-as-Code, Unified Alerting & Recording-Rule Dashboard Speed Knowledge Pack

Production Grafana engineering for Git-provisioned immutable dashboards, Prometheus recording rules for fast panels, Unified Alerting contact points, and RBAC.

## Included Skills
- `grafana-provisioning-as-code-and-gitops` - Git-Provisioned Dashboards & Datasources, Stable UIDs & Avoiding Click-Ops Drift
- `grafana-recording-rules-and-panel-perf` - Backing Heavy Panels with Recording Rules, $__rate_interval & Limiting All-Value Queries
- `grafana-unified-alerting-and-rbac` - Unified Alerting Notification Policies, SSO Team Role Sync & Anonymous Access Bans

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8f7ade20d007772c0c9525062b809fb0f62a2bfff3daf2109bcc8eafcf39db4c`)
- Verified `stateRoot`: `sha256-df72eba93a211b1bdb2e9c9b600a2c956e92d742ee5949da5174492115c14cb3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/grafana-dashboards-provisioning-as-code-pack/build.mjs
node examples/grafana-dashboards-provisioning-as-code-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
