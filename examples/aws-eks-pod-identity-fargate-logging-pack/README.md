# AWS EKS Pod Identity Over IRSA, VPC CNI Prefix Delegation & Control-Plane Audit Logs Knowledge Pack

Production Amazon EKS operations for EKS Pod Identity associations, VPC CNI prefix delegation IP scaling, control-plane audit logs, and managed add-on pinning.

## Included Skills
- `eks-pod-identity-vs-irsa` - EKS Pod Identity Associations, Reusable IAM Trust Policies & Blocking Node IMDS
- `eks-vpc-cni-prefix-delegation-and-ips` - VPC CNI Prefix Delegation (/28), Custom Networking & Preventing Subnet IP Exhaustion
- `eks-control-plane-logs-and-access-entries` - Selective Control-Plane Audit Logs, EKS Access Entries & Extended Support Avoidance

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 644c8b3efca3aa8eda11c00359a60c2cbecbe27205e2356796b1c614be7cbfe1`)
- Verified `stateRoot`: `sha256-8f81f347a319472b996fe5131b22f02edec5b098bddee0b3e130bdcaad4427ed`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-eks-pod-identity-fargate-logging-pack/build.mjs
node examples/aws-eks-pod-identity-fargate-logging-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
