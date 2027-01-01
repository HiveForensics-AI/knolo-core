# CNCF Harbor OCI Registry Immutability, Pull-Through Cache & Garbage Collection Pack

Original Apache-2.0 engineering runbook covering Harbor tag immutability, retention policies, Trivy vulnerability blocking, proxy cache, and safe blob GC.

## Included Skills
- `immutability-retention-and-proxy-cache` - Tag Immutability, Tag Retention & Upstream Proxy Cache
- `trivy-deployment-gates-and-online-gc` - Trivy Vulnerability Gates & Scheduled Blob Garbage Collection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d94f46dbe1f8fb0e2712fa4f5d0d23f28e5f0bec94765ee62d56ba2817427962`)
- Verified `stateRoot`: `sha256-c53dd37952689fee53230b6e33e4433151d89ca9c55cadf55477609f8f463aa1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/harbor-oci-registry-replication-gc-trivy-pack/build.mjs
node examples/harbor-oci-registry-replication-gc-trivy-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
