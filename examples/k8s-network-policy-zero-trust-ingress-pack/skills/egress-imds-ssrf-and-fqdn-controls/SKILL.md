---
name: egress-imds-ssrf-and-fqdn-controls
description: Block pod access to 169.254.169.254 metadata endpoints and route external egress through controlled gateways.
---
# Cloud IMDS Blocking, Egress Gateways & Static Allowlists

## Egress & Metadata Defense
- Explicitly block egress to `169.254.169.254/32` (cloud instance metadata service) via `ipBlock.except` or IMDSv2 hop-limit=1 so compromised workloads cannot steal node IAM credentials.
- Restrict external internet egress for sensitive namespaces to dedicated egress proxies or FQDN-aware policies (CiliumNetworkPolicy / Istio ServiceEntry) with audited TLS SNI logs.
