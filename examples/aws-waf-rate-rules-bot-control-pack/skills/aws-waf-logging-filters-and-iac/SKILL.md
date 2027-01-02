---
name: aws-waf-logging-filters-and-iac
description: Keep AWS WAF logs actionable and affordable by logging BLOCK/COUNT/CAPTCHA actions, redacting Authorization/Cookie headers, and tracking WCU budgets.
---
# WAF Logging & IaC Governance

## Observability & Cost
- Configure WAF **Logging Filters** to ship `BLOCK`, `COUNT`, and `CAPTCHA` events (dropping noisy `ALLOW` logs on static assets) to S3 via Firehose or CloudWatch to cut logging bills by 90%.
- Always configure `RedactedFields` to strip `Authorization`, `Cookie`, and sensitive query strings before WAF logs hit S3/SIEM.
- Track Web ACL Capacity Units (**WCU**, default limit `1,500` per ACL) in Terraform/CDK so adding Managed Rule Groups never fails mid-deploy.
