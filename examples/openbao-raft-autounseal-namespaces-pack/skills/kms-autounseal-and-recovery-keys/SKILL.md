---
name: kms-autounseal-and-recovery-keys
description: Configure KMS or Transit auto-unseal with strict recovery-key threshold governance and audit devices.
---
# Auto-Unseal Security Boundaries & Dual Audit Devices

## Operational Guidance
- Use cloud KMS or an external OpenBao Transit seal so node restarts unseal automatically without storing Shamir shares on disk, and split recovery keys (5 shares, threshold 3) across offline custodians.
- Enable at least two independent audit devices (file plus socket/syslog) so a single log-sink stall does not halt all OpenBao write operations.
