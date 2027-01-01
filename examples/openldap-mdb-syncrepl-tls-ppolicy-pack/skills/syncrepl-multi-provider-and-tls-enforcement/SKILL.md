---
name: syncrepl-multi-provider-and-tls-enforcement
description: Replicate directory state reliably over mTLS/StartTLS and block cleartext simple binds.
---
# Multi-Provider SyncRepl & Mandatory TLS Enforcement

## Operational Guidance
- Assign unique olcServerID values per node, enable syncprov overlay with sessionlog, and verify ContextCSN convergence across all providers.
- Enforce olcSecurity: tls=128 and olcDisallows: bind_anon so no client can transmit credentials over unencrypted port 389.
