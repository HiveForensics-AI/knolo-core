# AWS IAM Permission Boundaries, SCP Guardrails & KMS Envelope Encryption Knowledge Pack

Apache-2.0 cloud security pack for IAM least-privilege roles, sts:ExternalId confused-deputy guards, KMS key policies/grants, and VPC endpoint policy scoping.

## Included Skills
- `aws-iam-trust-confused-deputy` - AWS IAM Trust Policies, ConfusedDeputyExternalId & Session Tags
- `aws-iam-boundaries-scp` - AWS IAM Permission Boundaries, Organization SCPs & PassRole Restrictions
- `aws-kms-envelope-encryption` - AWS KMS Envelope Encryption, Encryption Context & Key Rotation

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 43c5df8a4263c0d8629383fd02e553be4626092a19594a75358ee933a7ab25fd`)
- Verified `stateRoot`: `sha256-628899a3480f78a93f214a0bad368d84bae35b9c6151710e6360dd0575c730d9`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/aws-iam-least-privilege-kms-pack/build.mjs
node examples/aws-iam-least-privilege-kms-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
