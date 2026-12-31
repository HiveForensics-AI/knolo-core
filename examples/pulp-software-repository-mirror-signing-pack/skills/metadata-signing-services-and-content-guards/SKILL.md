---
name: metadata-signing-services-and-content-guards
description: Sign Pulp 3 repository metadata via SigningService scripts and restrict private Distributions with ContentGuards.
---
# Automated Repository Metadata Signing & ContentGuard RBAC

## Operational Guidance
- Configure a Pulp SigningService backed by an isolated GPG/HSM key to sign APT Release and RPM repomd.xml metadata automatically on every publication.
- Attach RBACContentGuard or X509CertGuard to proprietary internal Distributions so build hosts authenticate with client certificates or scoped tokens.
