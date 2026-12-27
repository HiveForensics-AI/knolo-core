---
name: apisix-route-priority-and-upstream-checks
description: Prevent ambiguous route hijacks and upstream 502s in Apache APISIX using explicit route priorities, upstream health checks, and keepalive pools.
---
# Routing Determinism & Upstream Resilience

## Traffic Controls
- Assign explicit `priority` integers whenever wildcard/prefix routes (`/*`, `/api/*`) overlap with regex or `vars`-filtered routes in APISIX's `lua-resty-radixtree` router, and enforce route/schema validation tests in CI.
- Configure `upstream.checks` (active + passive unhealthy thresholds) and `retries` (only on idempotent `GET`/`HEAD` routes or `non_idempotent: false`) alongside `keepalive_pool` timeouts shorter than backend idle timeouts.
- Use `traffic-split` plugin for weighted canary releases (`95%` stable / `5%` canary) with header overrides for QA verification.
