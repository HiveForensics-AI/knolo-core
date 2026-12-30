---
name: ldaps-tls-and-key-seed-persistence
description: Terminate LDAPS with verified TLS certs and keep LLDAP_JWT_SECRET and LLDAP_KEY_SEED immutable in escrow.
---
# LDAPS Encryption & Immutable Key-Seed Secret Hygiene

## Operational Guidance
- Enable LDAPS (port 6360) with valid CA-signed certificates for all inter-service LDAP binds across networks rather than sending cleartext simple-bind credentials on port 3890.
- Generate strong random LLDAP_JWT_SECRET and LLDAP_KEY_SEED values once, store them in a secrets manager, and never change LLDAP_KEY_SEED in place without planning a full password re-encryption migration.
