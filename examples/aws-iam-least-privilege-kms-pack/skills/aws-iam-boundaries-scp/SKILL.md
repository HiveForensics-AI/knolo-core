---
name: aws-iam-boundaries-scp
description: Blocking privilege escalation paths (iam:PassRole, PutRolePolicy) with permission boundaries and org-level SCPs.
---

# AWS IAM Permission Boundaries, Organization SCPs & PassRole Restrictions

## Escalation Prevention
- Scope every `iam:PassRole` permission to explicit role ARNs and `iam:PassedToService` conditions; unrestricted `iam:PassRole` on `*` lets an attacker escalate via Lambda/EC2/ECS.
- Enforce IAM Permission Boundaries on developer-created roles and organization-wide SCPs blocking root usage, CloudTrail disabling, and unapproved AWS regions.
