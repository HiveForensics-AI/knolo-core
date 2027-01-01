---
name: certificate-plus-totp-and-group-profiles
description: Combine client cert authentication with RADIUS/PAM MFA and map users to isolated network groups.
---
# Client Certificates, RADIUS/TOTP MFA & Per-Group Policies

## Operational Guidance
- Use certificate auth paired with enable-auth PAM or RADIUS for two-factor access, verifying OCSP/CRL status against an internal PKI.
- Define config-per-group files to push tailored route, no-route, dns, and restrict-user-to-routes policies for contractors versus core SREs.
