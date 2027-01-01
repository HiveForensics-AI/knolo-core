# CNCF Argo Rollouts Progressive Delivery, Canary AnalysisTemplates, Blue-Green & Abort Pack

Original Apache-2.0 engineering runbook covering Argo Rollouts Canary/Blue-Green strategies, Prometheus/Datadog AnalysisTemplates, traffic routing, and instant rollback.

## Included Skills
- `canary-steps-and-analysistemplate-gates` - Canary Weight Steps & Automated AnalysisTemplate Gates
- `bluegreen-preview-and-scale-down-delay` - Blue-Green Preview Services & Scale-Down Delay
- `kubectl-argo-rollouts-and-traffic-plugins` - Traffic Router Integration & Rollout Incident Triage

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 63fbc97b50845a814c2599f5a81b626b64cd16514a42419510732aeda1c4b922`)
- Verified `stateRoot`: `sha256-a2177f9a0aafaba72afc776c37a19783e533d7a5bac841f2ddb56e9f339c05ee`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubernetes-argo-rollouts-canary-bluegreen-ops-pack/build.mjs
node examples/kubernetes-argo-rollouts-canary-bluegreen-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
