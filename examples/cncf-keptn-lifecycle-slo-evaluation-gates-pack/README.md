# CNCF Keptn Kubernetes Lifecycle Toolkit, Pre/Post-Deployment Tasks, Prometheus SLO Evaluations & OTel Tracing Pack

Original Apache-2.0 engineering runbook covering KeptnApp/KeptnWorkload annotations, KeptnEvaluationDefinition Prometheus/Datadog SLO gates, and OpenTelemetry deployment traces.

## Included Skills
- `pre-and-post-deployment-task-gates` - Declarative Pre/Post-Deployment KeptnTask Gates
- `prometheus-slo-evaluation-definitions` - Automated Prometheus/Mimir SLO Release Evaluations
- `opentelemetry-deployment-lifecycle-tracing` - OpenTelemetry Deployment Traces & DORA Metrics Export

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 899f231306f3b62a6b8c20e8acf96fd6001b0589f5b425dbbb03202b9751f302`)
- Verified `stateRoot`: `sha256-7c2ff8ab9b1e3a616954a29dea94c5db4a74fc60c2a04dda6ff3a907a69f8e22`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cncf-keptn-lifecycle-slo-evaluation-gates-pack/build.mjs
node examples/cncf-keptn-lifecycle-slo-evaluation-gates-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
