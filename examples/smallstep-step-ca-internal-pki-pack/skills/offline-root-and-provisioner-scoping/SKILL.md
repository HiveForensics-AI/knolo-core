---
name: offline-root-and-provisioner-scoping
description: Keep the step-ca root key offline and restrict each ACME, JWK, or OIDC provisioner to explicit DNS/CIDR claim templates.
---
# Offline Root Separation & Scoped step-ca Provisioners

## Operational Guidance
- Generate the root CA offline (or inside an HSM/YubiKey PIV slot via `step-kms-plugin`) and mount only the intermediate CA signing key on the online `step-ca` instance so a server compromise never forces fleet-wide root trust replacement.
- Restrict provisioners with `claims.maxTLSCertDuration: "24h"` and explicit `x509.allow.dns` / `ssh.allow.principals` allowlists so an ACME or cloud-instance provisioner cannot mint wildcard certificates for unrelated internal domains.
