---
name: incremental-bantime-and-recidive-escalation
description: Enable bantime.increment exponential backoff and the recidive jail to curb persistent credential-stuffing bots.
---
# Exponential Ban Escalation & Recidive Jail Protection

## Operational Guidance
- Enable bantime.increment = true with bantime.rndtime and a capped bantime.maxtime so repeat offenders escalate automatically from 10 minutes to multi-day bans without permanently filling firewall sets.
- Enable the recidive jail with a 1-day findtime and 1-week bantime over /var/log/fail2ban.log, keeping dbpurgeage larger than recidive findtime so SQLite ban history persists across restarts.
