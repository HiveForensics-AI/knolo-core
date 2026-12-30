---
name: strict-scope-and-offline-cert-sealing
description: Default to Sealed Secrets strict scope and seal manifests offline against a pinned public certificate.
---
# Strict Encryption Scope & Offline Public-Cert Sealing

## Operational Guidance
- Keep kubeseal default --scope strict (binding ciphertext to both exact namespace and Secret name) so a SealedSecret copied from staging into production or another namespace cannot be decrypted by the controller.
- Fetch and commit the controller public sealing certificate (kubeseal --fetch-cert > pub-cert.pem) into Git so developers seal new secrets offline without needing live cluster API read access.
