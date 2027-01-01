---
name: postscreen-and-milter-ordering
description: Absorb botnet storms in postscreen and wire Rspamd/OpenDKIM milters without breaking queue delivery.
---
# postscreen Pre-Filtering & Milter Pipeline Ordering

## Operational Guidance
- Enable postscreen_greet_action = enforce and weighted DNSBL thresholds to drop spam bots before spawning heavy smtpd processes.
- Set milter_default_action = tempfail (or accept based on SLA) and point both smtpd_milters and non_smtpd_milters to local Unix/loopback milter sockets.
