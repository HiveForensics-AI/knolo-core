---
name: trust-domain-federation-bundles
description: Configure SPIFFE trust-domain federation endpoints and bundle refresh intervals across multi-cluster meshes.
---
# Cross-Cluster SPIFFE Federation & Trust Bundle Verification

## Operational Guidance
- Expose SPIRE Server federation bundle endpoints with `https_spiffe` mutual authentication or pinned `https_web` WebPKI roots, and scope each registration entry with explicit `federatesWith` trust domains rather than wildcard trust.
- Monitor `spire_server_federated_bundle_refresh_age_seconds` and keep CA rotation overlap (`ca_ttl >= 24h`, rotation at 50%) wider than the maximum federation polling interval so cross-cluster mTLS handshakes never fail during CA rollover.
