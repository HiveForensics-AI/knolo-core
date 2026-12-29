# SCPs, RCPs, Permission Boundaries, and Session Policies

Guardrail policies restrict the MAXIMUM effective permissions — they NEVER grant permissions by themselves!

## Every layer narrows the allowed set (logical AND)

- **Service Control Policies (SCPs)**: apply to all principals (including account `root`, EXCEPT service-linked roles and the organization management account) inside member accounts; an action must be allowed at EVERY OU level from Root down to the member account.
- **Resource Control Policies (RCPs)**: apply to supported resources across accounts in the organization (protecting S3, STS, KMS, SQS, Secrets Manager even against external principals accessing a misconfigured resource policy!).
- **Permission Boundaries**: cap the maximum permissions an IAM user or role can exercise; when delegating `iam:CreateRole` / `iam:PutRolePolicy` to app teams, enforce `Condition: { StringEquals: { "iam:PermissionsBoundary": "<arn>" } }` AND deny `iam:DeleteRolePermissionsBoundary` so developers cannot escalate privileges by minting an unbounded admin role!
- **Session Policies** (passed to `AssumeRole` / `GetFederationToken`): intersect with the role's identity policies for that temporary session only.
