---
name: multi-hop-pki-workers-and-kms-seals
description: Chain Boundary PKI workers across private VPCs without exposing target subnets and protect root/worker-auth KMS keys.
---
# Multi-Hop PKI Workers & KMS Key Isolation

## Operational Guidance
- Deploy egress PKI workers inside private subnets that initiate outbound TLS connections to ingress workers, eliminating inbound firewall rules into database or management VPCs.
- Back Boundary controllers with cloud KMS (AWS KMS/GCP KMS/Vault Transit) for root, worker-auth, and recovery keys, never committing recovery KMS credentials to CI runners.
