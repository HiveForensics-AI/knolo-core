# Mattermost Self-Hosted HA Cluster, PostgreSQL/S3 Persistence, Bleve/OpenSearch & SSO Hardening Knowledge Pack

Original Apache-2.0 engineering runbook covering Mattermost multi-node gossip clustering, PostgreSQL read-replica routing, S3 file encryption, and SAML/OIDC MFA security.

## Included Skills
- `gossip-ha-clustering-and-s3-file-storage` - Encrypted Gossip HA Clustering & S3 File-Store Offload
- `oidc-saml-sso-and-plugin-governance` - Enterprise SSO/MFA Enforcement & Plugin Supply-Chain Hygiene
- `opensearch-indexing-and-retention-backups` - OpenSearch Full-Text Offload & Verified Database/S3 Backups

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f9f7870def55f79848dc3f3973e59f341e989f7728a158b3aeeea71eabb7f538`)
- Verified `stateRoot`: `sha256-f8e0473c1ca5b765ff685b922d60dd706da2809c234582506b08becb79888bac`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mattermost-selfhosted-ha-postgres-s3-pack/build.mjs
node examples/mattermost-selfhosted-ha-postgres-s3-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
