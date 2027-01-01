---
name: connection-multiplexing-and-fast-routing
description: Maximize backend connection reuse while avoiding session-state leaks.
---
# Multiplexing Diagnostics & Backend Failover Shunning

## Operational Guidance
- Audit stats_mysql_connection_pool and disable multiplexing only for sessions invoking temporary tables, GET_LOCK, or user variables.
- Tune mysql-shun_on_failures and mysql-connect_timeout_server_max so dead MySQL backends are evicted in sub-second intervals.
