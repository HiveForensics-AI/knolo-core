---
name: server-side-workflows-and-policy-checks
description: Keep custom workflow commands locked on the Atlantis server and enforce Conftest/OPA policy_check gates.
---
# Server-Locked Workflows & Mandatory Conftest Policy Checks

## Operational Guidance
- Keep allow_custom_workflows: false in server-side repos.yaml so untrusted PR authors cannot override atlantis.yaml commands to execute arbitrary shell scripts with Atlantis cloud IAM roles.
- Enable Atlantis policy_check (OPA/Conftest) against rendered plan JSON to automatically block public S3 buckets, wildcard IAM policies, or accidental stateful database deletions before apply.
