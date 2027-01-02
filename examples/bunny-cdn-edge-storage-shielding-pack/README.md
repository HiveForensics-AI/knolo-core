# Bunny.net CDN Origin Shielding, Token Auth & Edge Storage Replication Knowledge Pack

Original Apache-2.0 engineering runbook covering Bunny CDN Origin Shield collapse, SHA-256 URL Token Authentication, Perma-Cache geo-replication, and Bunny Stream HLS security.

## Included Skills
- `origin-shield-and-perma-cache` - Bunny CDN Origin Shielding, Perma-Cache & Request Coalescing
- `token-authentication-and-signed-urls` - URL Token Authentication, Directory Signing & Expiry Windows
- `cache-key-query-sort-and-purge` - Query String Sorting, Vary Hygiene & Tag-Based Cache Purging

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2e864dc5d124415d9bf4738cf7f7c44ee0f657c7a7c54388db7057ef568a8b6b`)
- Verified `stateRoot`: `sha256-bacaf91c768271d83ad22e11c397488dae68c0e6938984eac1968862e2771441`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/bunny-cdn-edge-storage-shielding-pack/build.mjs
node examples/bunny-cdn-edge-storage-shielding-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
