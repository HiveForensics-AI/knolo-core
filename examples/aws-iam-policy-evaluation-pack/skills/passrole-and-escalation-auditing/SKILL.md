# Auditing `iam:PassRole` and Privilege Escalation Paths

Many AWS privilege escalations require zero `iam:*` admin permissions — only broad `iam:PassRole` paired with a compute/service creation permission.

## Locking down `iam:PassRole`

- Never grant `iam:PassRole` on `Resource: "*"`: always scope `Resource` to exact target execution role ARNs AND constrain `Condition: { StringEquals: { "iam:PassedToService": "lambda.amazonaws.com" } }` (or the specific service principal).
- Audit combinations such as `iam:PassRole` + `ec2:RunInstances`, `lambda:CreateFunction` + `lambda:InvokeFunction`, `glue:CreateDevEndpoint`, `cloudformation:CreateStack`, and `ecs:RegisterTaskDefinition` + `ecs:RunTask`.

## Role trust policy hygiene

- Never trust `"Principal": { "AWS": "*" }` without strict `aws:PrincipalOrgID` or `aws:PrincipalArn` conditions; require `sts:ExternalId` on third-party cross-account trust policies to block confused-deputy role assumption.
- Scope OIDC federation trust policies (such as GitHub Actions) to exact `token.actions.githubusercontent.com:sub` repository + branch/environment patterns — NEVER wildcard `repo:org/*` if forks or untrusted repos exist in the org.
