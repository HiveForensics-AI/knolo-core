# AWS IAM Evaluation Order: Same-Account vs Cross-Account

Understanding whether identity-based and resource-based policies combine as a UNION or an INTERSECTION prevents accidental public/cross-account exposure and baffling `AccessDenied` bugs.

## Non-negotiable precedence rule

- An explicit `Deny` in ANY applicable policy (identity policy, resource policy, SCP, RCP, VPC endpoint policy, permission boundary, or session policy) ALWAYS wins unconditionally.
- Absent an explicit `Allow`, every request defaults to implicit `Deny`.

## Same-account vs cross-account difference

- **Same account**: an `Allow` in EITHER the principal's identity-based policy OR the resource's resource-based policy (such as an S3 bucket policy or KMS key policy) is sufficient (assuming no explicit `Deny` and allowed by SCP/RCP/boundaries). Exception: KMS keys still require the key policy to delegate IAM evaluation (`kms:*` to `:root`).
- **Cross-account**: BOTH the caller's account (identity policy + caller SCP) AND the target resource's account (resource-based policy + target RCP/SCP) MUST explicitly `Allow` the action — unless the caller assumes an IAM Role in the target account (in which case the role's trust policy + caller's `sts:AssumeRole` both allow assumption, and subsequent calls evaluate inside the target account).
