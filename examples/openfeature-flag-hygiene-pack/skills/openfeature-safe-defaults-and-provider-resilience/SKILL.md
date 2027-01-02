---
name: openfeature-safe-defaults-and-provider-resilience
description: Ensure feature flag outages never take down applications by coding safe fallbacks, using OpenFeature streaming/relay providers, and never making blocking per-request flag RPCs.
---
# OpenFeature Resilience & Fail-Safe Defaults

## Runtime Safety
- Program against vendor-neutral `openfeature` SDK APIs (`client.getBooleanValue('new-checkout', false, evalContext)`) and choose the **default fallback value** deliberately so a flag-provider outage degrades safely to the proven stable code path.
- Evaluate flags in-process from streaming/polled rulesets (or a local Relay Proxy / `flagd` sidecar)—never make synchronous remote HTTP calls to a SaaS flag vendor on every incoming user request.
- Pass immutable, complete `EvaluationContext` (`targetingKey: userId`, `tenantId`, `region`, `plan`) so percentage rollouts hash deterministically without flickering between page loads.
