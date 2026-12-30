---
name: custom-yaml-graph-policies-and-sarif
description: Author organization-specific Checkov YAML graph policies and upload SARIF findings to GitHub Code Scanning.
---
# Custom Org Graph Policies & Native PR SARIF Annotations

## Operational Guidance
- Write custom Checkov YAML graph policies (enforcing mandatory cost-center tags, approved cloud regions, or KMS key usage across linked resources) rather than maintaining brittle regex scripts.
- Emit Checkov output as SARIF (-o sarif) and upload to GitHub Code Scanning so reviewers see exact file/line security findings inline on pull requests.
