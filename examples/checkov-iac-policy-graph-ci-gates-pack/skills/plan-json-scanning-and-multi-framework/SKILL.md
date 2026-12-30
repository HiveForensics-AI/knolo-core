---
name: plan-json-scanning-and-multi-framework
description: Scan both raw OpenTofu/Terraform HCL and rendered tfplan.json with Checkov for accurate variable evaluation.
---
# Rendered Plan JSON Scanning & Multi-Framework Coverage

## Operational Guidance
- Run Checkov against rendered tofu show -json tfplan in addition to static HCL directories so dynamic module variables, for_each loops, and conditional IAM bindings are evaluated with real resolved values.
- Keep Checkov checks pinned to a versioned .checkov.yaml config covering terraform, kubernetes, helm, dockerfile, and github_actions so developers reproduce CI failures locally with one command.
