# CNCF OpenCost Kubernetes Cost Allocation, Idle-Waste Attribution & Cloud Billing Reconciliation Knowledge Pack

Original Apache-2.0 engineering runbook covering OpenCost Prometheus scrape wiring, cloud provider pricing reconciliation, shared-namespace cost allocation, and FinOps alerts.

## Included Skills
- `prometheus-metrics-and-pricing-accuracy` - OpenCost Pricing Calibration & Required Metric Feeds
- `label-taxonomy-and-idle-cost-attribution` - Chargeback Label Taxonomy & Transparent Idle-Waste Attribution
- `automated-budget-alerts-and-rightsizing` - Automated Spend-Anomaly Checks & Rightsizing Feedback Loops

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 5c6500942a96c3c83acee2b001adbcc9a9cc545cad99d541f0c7e3d14111cfd7`)
- Verified `stateRoot`: `sha256-49d277d16c862db4dfbfa42082a99cde5c046b3bd5b0915892633830c8142a85`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/opencost-kubernetes-finops-allocation-pack/build.mjs
node examples/opencost-kubernetes-finops-allocation-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
