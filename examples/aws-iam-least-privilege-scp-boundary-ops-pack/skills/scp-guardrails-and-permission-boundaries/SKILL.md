---
name: scp-guardrails-and-permission-boundaries
description: Prevent privilege escalation and root-account misuse across multi-account clouds.
---
# Organization SCP Guardrails & Delegated Permission Boundaries

## Operational Guidance
- Apply AWS Organizations SCPs blocking root-user API calls, CloudTrail disabling, public S3 block removal, and unauthorized regions across member accounts.
- Require IAM Permission Boundaries on developer/CI roles that can create new roles so delegated automation can never escalate past its own ceiling.
