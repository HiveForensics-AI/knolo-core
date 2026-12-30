---
name: act-runner-isolation-and-branch-protection
description: Harden Gitea act_runner Docker sandboxes and enforce signed-commit and required-check branch rules.
---
# act_runner Sandbox Hardening & Branch-Protection Governance

## Operational Guidance
- Configure Gitea act_runner config.yaml with explicit container.network restrictions (blocking RFC1918 internal management subnets), container.privileged: false, and valid_volumes allowlists.
- Enforce repository branch protection requiring passing CI status checks, peer approvals, and GPG/SSH commit signature verification on release branches.
