# Image Signature Verification & Mutable Tag Prevention

## Supply-Chain Enforcement With verifyImages
- Combine `verifyImages` rules (verifying Cosign/Sigstore keyless OIDC issuer + subject regex or KMS public keys) with `mutateDigest: true` and `required: true` so every admitted Pod resolves and pins an immutable `sha256:` image digest.
- Enforce a companion rule disallowing `:latest` or untagged image references and restricting allowed registries to internal signed mirrors.
- Cache registry metadata safely and set bounded timeout/retry flags on the admission controller so an external OCI registry hiccup does not stall unrelated cluster mutations.\n