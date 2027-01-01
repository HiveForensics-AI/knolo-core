---
name: node-and-workload-attestation-hardening
description: Issue verifiable cryptographic identities without static API secrets.
---
# Cryptographic Node & Workload Attestation in SPIRE

## Operational Guidance
- Use hardware or cloud-native SPIRE node attestors (k8s_psat, aws_iid, tpm_devid) paired with strict Kubernetes workload selectors (k8s:ns, k8s:sa, k8s:pod-label) so spoofed pods cannot claim SVIDs.
- Keep X.509 SVID default_x509_svid_ttl at 1–4 hours so compromised leaf keys expire quickly without heavy CRL distribution.
