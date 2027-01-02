---
name: logstash-dissect-anchored-grok-and-pipelines
description: Cut Logstash CPU usage 3x-5x and prevent noisy streams from blocking critical logs using dissect, anchored grok patterns, and pipelines.yml isolation.
---
# Parser Performance & Pipeline Isolation

## CPU & Isolation Rules
- Replace heavy `grok` regexes with `dissect` (delimiter-based) or `json` filters whenever log formats are structured; when `grok` is unavoidable, **anchor patterns with `^`** and set `timeout_millis` so unmatched lines never trigger catastrophic regex backtracking.
- Split unrelated log sources into independent pipelines in `pipelines.yml` (each with dedicated `pipeline.workers` and `pipeline.batch.size`) instead of giant `if/else` monolith configs—a slow output in one pipeline will not block others.
- Test config syntax (`logstash --config.test_and_exit`) and sample payloads before deploying.
