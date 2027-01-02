# Sonatype Nexus Repository Proxy Layering, Blob Store Compact Tasks & Content Selectors Knowledge Pack

Artifact server operations for Sonatype Nexus Group/Hosted/Proxy layering, automated Cleanup Policies + Compact Blob Store tasks, and least-privilege Content Selectors.

## Included Skills
- `nexus-group-hosted-proxy-and-routing-rules` - Group > Hosted > Proxy Ordering, Routing Rules & Blocking Dependency Confusion
- `nexus-cleanup-policies-and-blob-compact` - Cleanup Policies Plus Mandatory Compact Blob Store Tasks & Docker Soft-Delete GC
- `nexus-content-selectors-backups-and-jvm` - Scoped Content Selectors, Consistent DB+Blob Backups & OrientDB/PostgreSQL Sizing

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d45df962627a43e9ba567ac152626cf649f219402e80879e02a953334a03707b`)
- Verified `stateRoot`: `sha256-5eaf838fe2ac9dd27b49fb042381e97cd245db378a4910d2734c4af59cb9cb20`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/nexus-repository-proxy-cleanup-pack/build.mjs
node examples/nexus-repository-proxy-cleanup-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
