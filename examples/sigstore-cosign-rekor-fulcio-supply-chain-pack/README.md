# Sigstore Cosign, Fulcio Keyless Signing & Rekor Transparency Log Pack

Original Apache-2.0 engineering runbook covering Cosign OIDC keyless signing, SLSA provenance attestations, Rekor bundle offline verification, and policy checks.

## Included Skills
- `keyless-oidc-signing-and-rekor-bundles` - Fulcio OIDC Keyless Signing & Offline Rekor Bundles
- `slsa-provenance-attestations` - In-Toto SLSA Provenance Attestation Verification

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f050eb3e029ca97a10747b39139afeb7f448d5e9e405cc7a5a535fd567434139`)
- Verified `stateRoot`: `sha256-64a5210261748fcdde9acd12d36e35e449109ecb907e3e4f97520fe5153791d2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/sigstore-cosign-rekor-fulcio-supply-chain-pack/build.mjs
node examples/sigstore-cosign-rekor-fulcio-supply-chain-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
