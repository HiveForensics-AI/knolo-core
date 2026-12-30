---
name: smtp-pool-throttling-and-ip-warmup
description: Tune listmonk SMTP max_conns, batch_size, and sliding_window_rate to protect sender reputation.
---
# SMTP Pool Rate Throttling & Sender-Reputation Protection

## Operational Guidance
- Configure listmonk SMTP pool max_conns, max_msg_retries, and message_rate explicitly below your SES/Postmark/Stalwart per-second quotas so large campaigns never trigger provider 421 throttling or IP reputation penalties.
- Enforce double opt-in on all public subscription lists, publish valid SPF/DKIM/DMARC records, and include one-click RFC 8058 List-Unsubscribe headers on every campaign.
