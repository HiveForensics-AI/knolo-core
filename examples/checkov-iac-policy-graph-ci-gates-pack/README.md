# Bridgecrew Checkov IaC Static Security Scanning, Custom Graph Policies & Baseline Drift Gates Knowledge Pack

Original Apache-2.0 engineering runbook covering Checkov OpenTofu/Terraform/Kubernetes/Dockerfile scans, YAML graph policies, baseline ratcheting, and SARIF PR annotations.

## Included Skills
- `plan-json-scanning-and-multi-framework` - Rendered Plan JSON Scanning & Multi-Framework Coverage
- `baseline-ratcheting-and-inline-waivers` - Baseline Ratcheting & Auditable Inline Waiver Governance
- `custom-yaml-graph-policies-and-sarif` - Custom Org Graph Policies & Native PR SARIF Annotations

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 06aa3c6fdd0701862305fbc9a48f9340eebf76116ac59c133833c7a0c94f5abf`)
- Verified `stateRoot`: `sha256-9c8d925f6808cef0fa9ba7a9cbac45fa5811ff465ec9ba60df3585daf8a575cf`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/checkov-iac-policy-graph-ci-gates-pack/build.mjs
node examples/checkov-iac-policy-graph-ci-gates-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
