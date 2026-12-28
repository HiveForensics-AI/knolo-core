---
name: route53-dnssec-query-logs-and-lock
description: Protect public Route 53 hosted zones against hijacks and accidental Terraform deletion using DNSSEC KMS KSKs, query logging, and lifecycle prevent_destroy.
---
# Zone Security & Accidental-Delete Protection

## Security & IaC
- Enable Route 53 **DNSSEC signing** with an asymmetric `ECC_NIST_P256` KMS Key-Signing Key (`us-east-1`), verifying the DS record chain with `delv` / DNSViz before closing the change ticket.
- Add `lifecycle { prevent_destroy = true }` on every production `aws_route53_zone` resource in Terraform and back up exported zone files automatically before major refactors.
- Enable Route 53 Resolver Query Logging on production VPCs (shipping to S3/Security Lake) and attach Route 53 Resolver DNS Firewall managed domain lists to block C2/malware egress.
