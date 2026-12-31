---
name: vault-credential-store-and-session-revocation
description: Broker ephemeral Vault database and SSH credentials into Boundary sessions with automatic lease revocation.
---
# Vault Dynamic Credential Brokering & Automatic Lease Revocation

## Operational Guidance
- Attach a Vault credential store using a renewable periodic token scoped strictly to designated database/ssh roles so operators connect via boundary connect postgres without seeing static passwords.
- Verify that closing or canceling a Boundary session triggers immediate Vault lease revocation and audit-log emission for compliance review.
