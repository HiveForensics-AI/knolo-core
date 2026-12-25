# Docker Multi-Stage Builds, Distroless Hardening & SBOM Supply-Chain Knowledge Pack

Apache-2.0 container security pack for reproducible Dockerfiles, non-root distroless runtime stages, BuildKit secret mounts, and digest-pinned base images.

## Included Skills
- `docker-multistage-distroless` - Docker Multi-Stage Distroless Runtime & Non-Root User Enforcement
- `docker-buildkit-secrets-cache` - Docker BuildKitSecretMount, Cache Mounts & Layer Hygiene
- `docker-sbom-cosign-provenance` - Container SBOM Attestations, SLSA Provenance & Cosign Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 50b710c0a7d73836ff20be21197668343a8d60ee26c9355870fc3e5f71a21149`)
- Verified `stateRoot`: `sha256-5281713c070afa99a29c846c78b618f80fcca43da18cafeb5bcf08f5002266c3`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/docker-multi-stage-supply-chain-pack/build.mjs
node examples/docker-multi-stage-supply-chain-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
