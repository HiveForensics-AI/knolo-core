# SPIFFE & SPIRE Workload Identity Attestation, SVID Rotation & Federation Pack

Original Apache-2.0 engineering runbook covering SPIRE server/agent node attestation, X.509/JWT SVID short TTLs, trust domain federation, and upstream CA chaining.

## Included Skills
- `node-and-workload-attestation-hardening` - Cryptographic Node & Workload Attestation in SPIRE
- `upstream-authority-and-federation` - Upstream Authority Chaining & Cross-Cluster Federation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: c4219ea3010b9c03a752fdbb5cf1110720fd2cb4e17e07090da4a02c77370560`)
- Verified `stateRoot`: `sha256-d83fb11996c0052011ffb5a24653a99f57baaf57596cecced5b63381f177eafd`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/spiffe-spire-workload-identity-mtls-ops-pack/build.mjs
node examples/spiffe-spire-workload-identity-mtls-ops-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
