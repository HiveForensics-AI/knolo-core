---
name: multi-region-routing-and-cooldown-fallbacks
description: Configure LiteLLM router model_list aliases, cooldown_time, and explicit fallback chains for 429/5xx resilience.
---
# Multi-Provider Aliases, Cooldowns & Automatic Fallbacks

## Operational Guidance
- Map logical model_name aliases across multiple regional deployments or providers with routing_strategy=least-busy (or usage-based-routing-v2) and explicit allowed_fails / cooldown_time so a single region HTTP 429 spike shifts traffic cleanly.
- Separate context_window_fallbacks from content_policy_fallbacks and standard fallbacks so long-prompt errors route to higher-context models instead of burning retries on an identical context limit.
