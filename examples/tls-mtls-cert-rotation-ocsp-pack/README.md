# TLS 1.3, Zero-Downtime mTLS Rotation & Certificate Pinning Safety Knowledge Pack

Apache-2.0 transport security pack for dual-CA mTLS trust-bundle rotation, TLS 1.3 cipher/SNI enforcement, leaf SAN validation, and avoiding brittle leaf-cert pinning.

## Included Skills
- `tls-mtls-dual-bundle-rotation` - mTLS DualBundleRotation, Overlapping Trust Anchors & Automated Renewal
- `tls-13-hostname-san-validation` - TLS 1.3 Strict Enforcement, SAN Hostname Verification & SNI Safety
- `tls-revocation-pinning-risks` - Short-Lived Certs Over CRL/OCSP & Avoiding Brittle Leaf Pinning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 533fef401cf515e54d1b986b520c8836cd4fbaa913e26ba61a8e244f2e9c1be3`)
- Verified `stateRoot`: `sha256-02938d872a4e3fe0be2bcbf4dc9d2153dd1663417a32f9afb561c677d821fa2e`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/tls-mtls-cert-rotation-ocsp-pack/build.mjs
node examples/tls-mtls-cert-rotation-ocsp-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
