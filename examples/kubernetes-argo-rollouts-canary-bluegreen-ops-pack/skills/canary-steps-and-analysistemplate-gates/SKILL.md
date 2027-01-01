---
name: canary-steps-and-analysistemplate-gates
description: Catch error-rate regressions at 5% traffic and abort rollouts automatically in seconds.
---
# Canary Weight Steps & Automated AnalysisTemplate Gates

## Operational Guidance
- Structure Rollout steps progressively (e.g., setWeight 5 -> pause 3m -> analysis -> setWeight 25 -> pause 5m -> analysis -> 100) using Prometheus/Datadog AnalysisTemplates checking success-rate and p99 latency.
- Use successCondition and failureLimit >= 2 on metric queries so a single transient scrape glitch does not trigger false aborts while real 5xx spikes abort cleanly.
