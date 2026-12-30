# Aqua kube-bench CIS Kubernetes Benchmark Auditing, Automated Node Jobs & Remediation Tracking Knowledge Pack

Original Apache-2.0 engineering runbook covering kube-bench control-plane/worker CIS benchmark profiles, managed EKS/GKE/AKS targets, and JUnit/JSON compliance gates.

## Included Skills
- `platform-specific-cis-benchmark-targets` - Platform-Matched CIS Profiles & Accurate Target Scoping
- `json-junit-export-and-drift-alerting` - Scheduled Compliance CronJobs & Structured Drift Alerts
- `remediation-via-immutable-iac` - Immutable IaC Remediation & Zero-Privilege Cleanup

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 6bb1899499bf44a9317d1df49ee7247ddab683c56ac5805bacb222e0d172992c`)
- Verified `stateRoot`: `sha256-b51af1cd24d73030a9ed884995403358e7c8b049f1c049c9c45f14384dab5ab7`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kubebench-cis-kubernetes-compliance-pack/build.mjs
node examples/kubebench-cis-kubernetes-compliance-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
