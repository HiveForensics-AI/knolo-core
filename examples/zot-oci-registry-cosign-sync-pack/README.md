# Zot Native OCI Registry Storage Deduplication, Cosign Signature Verification & Upstream Sync Knowledge Pack

Original Apache-2.0 engineering runbook covering Zot OCI-only layout storage, upstream mirror/sync policies, garbage collection, and Supply-Chain signature/CVE extensions.

## Included Skills
- `oci-storage-dedup-and-gc-safety` - Zot OCI Blob Deduplication & Safe Garbage Collection
- `upstream-sync-and-airgapped-mirrors` - Deterministic Pull-Through Sync & Upstream Mirror Pinning
- `referrers-api-and-cve-search-extensions` - OCI 1.1 Referrers API & Built-In Trust/CVE Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 25a83f77ed62966752badecf8c78f1950981f275a04069e925bfe11fc24f0c60`)
- Verified `stateRoot`: `sha256-e0e15650adda08fa9b860234c19f87a5ccd530cc5d64f7f400ec14d015561026`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/zot-oci-registry-cosign-sync-pack/build.mjs
node examples/zot-oci-registry-cosign-sync-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
