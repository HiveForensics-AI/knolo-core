# Kubecost Multi-Cluster Kubernetes FinOps, Thanos Aggregation & Cloud Billing Reconciliation Knowledge Pack

Original Apache-2.0 engineering runbook covering Kubecost multi-cluster Thanos/S3 federation, AWS CUR/GCP/Azure billing integration, GPU allocation, and savings alerts.

## Included Skills
- `cloud-billing-reconciliation-and-discounts` - Cloud Billing Reconciliation & Enterprise Discount Calibration
- `multicluster-s3-federation-and-retention` - Federated S3/GCS ETL Architecture & Multi-Cluster Scaling
- `rightsizing-budgets-and-idle-alerts` - Recurring FinOps Alerts, Orphaned Assets & GPU Efficiency

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: df5aa3a92d515cb9556cb1ac2ef2a7cfa10feb8e5168fef59dbbd35546b8950f`)
- Verified `stateRoot`: `sha256-9b8e59a3af823d053e2854e820a1a69286bf560fccce88ee8364cb2057d6d91c`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubecost-finops-multi-cluster-chargeback-pack/build.mjs
node examples/kubecost-finops-multi-cluster-chargeback-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
