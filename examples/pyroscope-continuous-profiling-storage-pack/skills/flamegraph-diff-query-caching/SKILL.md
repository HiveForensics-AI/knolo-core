---
name: flamegraph-diff-query-caching
description: Optimize Pyroscope query-frontend split intervals, Memcached result caching, and differential flamegraph comparisons.
---
# Query-Frontend Splitting & Differential Flamegraph Triage

## Operational Guidance
- Set query_frontend.split_queries_by_interval (1h) with Memcached caching so repeated release-over-release differential flamegraph queries reuse immutable historical blocks.
- Compare identical traffic windows (service_name, git_sha) in differential flamegraphs and verify alloc_space versus inuse_space separately to distinguish allocation churn from retained heap leaks.
