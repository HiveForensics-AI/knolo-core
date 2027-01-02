# Packer Immutable Golden Images, Deterministic Provisioners & Vulnerability Gates Knowledge Pack

Immutable infrastructure pipelines for HCL2 Packer golden images, CIS hardening, SBOM/CVE quality gates, and automated AMI lifecycle cleanup.

## Included Skills
- `packer-hcl2-pinned-sources-and-hermetic` - HCL2 Pinned Base Images, Clean Provisioning & Zero-Secret Artifacts
- `packer-security-gates-and-cis-testing` - InSpec/Goss Validation, Trivy CVE Gates & Encrypted Root Volumes
- `packer-image-promotion-and-deregistration` - Channel Promotion (Canary/Prod) & Automated Stale AMI/Snapshot Pruning

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d61ab1f7e9199f49efdb773a34bd6b1d1570740912036490594b888bd7d09ea0`)
- Verified `stateRoot`: `sha256-124ea47726a6732fc2f8fc9b8564a28b8d3369860ba5c925bd9f91e30a936072`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/packer-immutable-golden-ami-pack/build.mjs
node examples/packer-immutable-golden-ami-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
