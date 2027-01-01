# Hugo Static Site Engineering, Extended Builds, Asset Fingerprinting, CSP & Edge Cache Pack

Original Apache-2.0 engineering runbook covering Hugo Extended reproducible builds, SRI subresource integrity, immutable cache headers, and dead-link CI gates.

## Included Skills
- `asset-fingerprinting-and-sri-integrity` - Hugo Pipes Fingerprinting, Minification & SRI Hashes
- `pinned-hugo-extended-and-ci-checks` - Pinned Hugo Extended Version & Strict CI Quality Gates
- `security-headers-and-goldmark-safety` - Goldmark HTML Safety & Static Edge Security Headers

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fc7cefc146ab514e7fb86b0d03743d15e69b958a2d8f49263118df04b9d4aaab`)
- Verified `stateRoot`: `sha256-e00bb264d18fec4843239859f78e70489b1b6c588f02d844fc533125dbda54ed`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/hugo-static-site-ci-csp-cache-headers-pack/build.mjs
node examples/hugo-static-site-ci-csp-cache-headers-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
