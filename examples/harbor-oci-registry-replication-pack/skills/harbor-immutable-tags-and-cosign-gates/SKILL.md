---
name: harbor-immutable-tags-and-cosign-gates
description: Lock down container supply chains in Harbor using immutable release tags, Cosign signature enforcement, and Trivy Critical/High pull blocking.
---
# Harbor Supply-Chain Policy Gates

## Deployment Security
- Configure **Tag Immutability** rules (`v*`, `release-*`, `prod-*`) on production `harbor` projects so CI or compromised credentials can never overwrite a released tag with malicious layers.
- Enable Harbor's built-in **Deployment Security** gates per production project: require valid **Cosign/Notation** signatures (`cosign verify`) AND block pulling artifacts containing unpatched `Critical`/`High` CVEs detected by Trivy.
- Scope CI push/pull credentials to **Project Robot Accounts** with expiration dates and minimal `push`/`pull` permissions instead of admin user accounts.
