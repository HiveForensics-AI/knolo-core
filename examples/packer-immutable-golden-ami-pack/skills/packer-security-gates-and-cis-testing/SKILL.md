---
name: packer-security-gates-and-cis-testing
description: Enforce compliance before promoting Packer images using Goss/InSpec assertions, vulnerability scans, and encrypted volume defaults.
---
# Pre-Promotion Security & Compliance Gates

## Verification Pipeline
- Run automated image tests (Goss or InSpec) during the Packer build to assert kernel sysctls, disabled root SSH login, systemd services, and required monitoring agents are installed.
- Generate an SBOM (Syft) and scan packages (Trivy/Grype) before publishing the image ID to SSM Parameter Store or HCP Packer, failing the build on unpatched Critical CVEs.
- Enforce EBS encryption (`encrypt_boot = true`) and IMDSv2 (`imdsv2_support = "v2.0"`) on all AWS AMI outputs.
