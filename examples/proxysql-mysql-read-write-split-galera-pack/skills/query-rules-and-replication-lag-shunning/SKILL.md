---
name: query-rules-and-replication-lag-shunning
description: Route read traffic to replicas without serving stale reads after writes.
---
# Deterministic Query Rules & Lag-Aware Read Splitting

## Operational Guidance
- Define mysql_query_rules matching ^SELECT.*FOR UPDATE to the writer hostgroup first, then route plain ^SELECT statements to the reader hostgroup with mysql_servers max_replication_lag tuned to your SLA.
- Always run LOAD MYSQL QUERY RULES TO RUNTIME; followed by SAVE MYSQL QUERY RULES TO DISK; so changes survive ProxySQL restarts.
