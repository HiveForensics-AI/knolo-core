---
name: eks-pod-identity-vs-irsa
description: Simplify cross-cluster Kubernetes IAM on Amazon EKS using EKS Pod Identity instead of per-cluster OIDC trust policies, while blocking IMDSv1.
---
# AWS EKS Pod Identity & Credential Isolation

## IAM Standards
- Prefer **EKS Pod Identity** (`pod-identity` agent add-on + `aws_eks_pod_identity_association`) over legacy OIDC IRSA on new clusters—one IAM role trust policy (`pods.eks.amazonaws.com`) works cleanly across clusters without editing OIDC thumbprints or trust documents per cluster.
- Enforce **IMDSv2** with `http_put_response_hop_limit = 1` on every EKS node launch template so application pods can **never** steal the worker node's EC2 IAM instance profile credentials.
- Never bind broad `AdministratorAccess` or `*` S3 policies to workload ServiceAccounts; audit IAM Access Analyzer findings regularly.
