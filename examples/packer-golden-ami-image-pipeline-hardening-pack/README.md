# HashiCorp Packer Golden Image Pipelines, CIS Hardening & Manifest Pinning Pack

Original Apache-2.0 engineering runbook covering Packer HCL2 immutable AMI builds, CIS benchmark validation, Goss/InSpec smoke tests, and image deprecation.

## Included Skills
- `hcl2-golden-images-and-goss-verification` - Immutable HCL2 Builds & Pre-Publish Goss/InSpec Verification
- `manifest-pinning-and-lifecycle-deregistration` - Manifest Artifact Pinning & Automated Image Deprecation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: e134a515c4827180f2aa583d320c9e906fcc733f6da4b7f064bed2a02f9dce03`)
- Verified `stateRoot`: `sha256-019ff560b38dd5d83ded7b61415c777cb1746bdf5bcf5be211e34bdf5244e406`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/packer-golden-ami-image-pipeline-hardening-pack/build.mjs
node examples/packer-golden-ami-image-pipeline-hardening-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
