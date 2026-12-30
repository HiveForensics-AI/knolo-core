---
name: nebula-ca-signing-and-group-scoping
description: Issue short-lived Nebula host certificates with strict IP/group constraints and offline CA rotation.
---
# Nebula Offline CA Rotation & Scoped Host Certificates

## Operational Guidance
- Keep the Nebula root CA key offline and sign node certificates (nebula-cert sign) with narrow -groups (db-reader, edge-proxy) and bounded -duration 720h lifetimes rather than multi-year wildcard credentials.
- Roll CA keys with zero downtime by embedding both the old and new CA certs in pki.ca across the fleet before cutting over signing to the new CA and retiring the old certificate via pki.blocklist fingerprints.
