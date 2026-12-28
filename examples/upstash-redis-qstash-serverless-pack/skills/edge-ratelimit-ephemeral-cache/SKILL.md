---
name: edge-ratelimit-ephemeral-cache
description: Configure @upstash/ratelimit sliding windows with in-isolate ephemeral caching and explicit timeout fallbacks.
---
# Serverless Rate Limiting, Ephemeral Caches & Fail-Open Policy

## Resilient Edge Quotas
- Pass an isolate-scoped `ephemeralCache: new Map()` to `@upstash/ratelimit` so blocked abusers short-circuit in memory without burning Redis commands.
- Wrap rate-limit checks in a strict timeout (e.g. 500 ms) with an explicit fail-open (public reads) or fail-closed (auth/OTP endpoints) policy.
