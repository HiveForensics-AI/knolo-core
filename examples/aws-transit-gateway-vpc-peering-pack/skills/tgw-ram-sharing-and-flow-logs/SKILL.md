---
name: tgw-ram-sharing-and-flow-logs
description: Govern multi-account AWS Transit Gateway attachments safely with AWS RAM organization sharing, explicit attachment approval, and TGW Flow Logs.
---
# Multi-Account RAM & Visibility

## Governance & Observability
- Share the Transit Gateway from a dedicated Network Account via **AWS RAM** scoped strictly to your AWS Organization/OUs, keeping `AutoAcceptSharedAttachments: disable` (or enforcing attachment approval via IaC/automation) so rogue accounts cannot attach unapproved CIDRs.
- Enable **Transit Gateway Flow Logs** (`Parquet` to S3) to audit cross-VPC traffic spikes, dropped blackhole flows, and unexpected data-transfer charges.
- Monitor `PacketDropCountBlackhole`, `PacketDropCountNoRoute`, and `BytesIn`/`BytesOut` in CloudWatch.
