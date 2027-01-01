---
name: imdsv2-and-access-analyzer-pruning
description: Stop SSRF instance-credential theft and shrink stale IAM blast radius.
---
# Mandatory IMDSv2 Enforcement & Continuous Unused-Permission Pruning

## Operational Guidance
- Enforce EC2 Instance Metadata Service v2 (IMDSv2, http_tokens=required, http_put_response_hop_limit=1 on container hosts) across all launch templates and SCPs.
- Use IAM Access Analyzer unused-access findings to replace wildcard actions with minimal observed permissions and zero long-lived IAM user access keys.
