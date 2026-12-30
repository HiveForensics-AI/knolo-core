# cert-manager trust-manager Cluster CA Bundle Distribution, Private PKI Rotation & JKS/PKCS12 Sync Knowledge Pack

Original Apache-2.0 engineering runbook covering trust-manager Bundle CRDs, safe overlapping CA rotation, namespaceSelector scoping, and zero-drift public/private trust.

## Included Skills
- `declarative-bundle-crds-and-default-cas` - Declarative trust-manager Bundles & Combined Public/Private Trust
- `overlapping-ca-rotation-and-jks-targets` - Zero-Downtime Overlapping CA Rotation & JVM JKS/PKCS12 Targets
- `trust-namespace-hardening-and-readiness` - Trust Namespace Hardening & Rogue-CA Injection Defense

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 436c335d8f05e6c2f5ce9a0e62f9340aacb4b0f4f859f796bda90fe3dea577a9`)
- Verified `stateRoot`: `sha256-51e112026a110a231f000972564fd80a5e1e742d1b548e736ea781cf224cedf2`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/cert-manager-trust-manager-ca-bundles-pack/build.mjs
node examples/cert-manager-trust-manager-ca-bundles-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
