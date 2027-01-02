# JFrog Artifactory Virtual/Remote Proxies, AQL Retention Cleanup & Checksum Storage Knowledge Pack

Enterprise artifact repository operations for JFrog Artifactory virtual/remote/local repo layering, AQL cleanup policies, dependency-confusion defense, and HA storage.

## Included Skills
- `artifactory-repo-layering-and-dep-confusion` - Virtual > Local > Remote Layering & Blocking Dependency Confusion Attacks
- `artifactory-aql-cleanup-and-storage-gc` - AQL Retention Policies, Snapshot Caps & Checksum-Based Binary GC
- `artifactory-scoped-tokens-and-xray-gates` - Short-Lived OIDC/Scoped Tokens, BuildInfo Traceability & Xray/CVE Gates

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fc1dc2f5983d36f5a2fa428d34f08d9832359093e1b249d9f73ab70a798647ef`)
- Verified `stateRoot`: `sha256-ac230c2acceb3b7c8ad9ea147b6c55edbbdf771e16e8e5eae915e78f544aec94`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/artifactory-jfrog-proxy-retention-pack/build.mjs
node examples/artifactory-jfrog-proxy-retention-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
