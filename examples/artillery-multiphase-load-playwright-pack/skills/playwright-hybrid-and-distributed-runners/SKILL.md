---
name: playwright-hybrid-and-distributed-runners
description: Combine high-RPS HTTP scenarios with low-concurrency Playwright browser checks and distributed Fargate/Lambda runners.
---
# Hybrid API + Playwright Flows & Distributed Load Generation

## Operational Guidance
- Pair high-volume HTTP API load with a small percentage of Artillery Playwright scenarios to capture real Core Web Vitals (LCP, CLS, INP) while the backend is under sustained load.
- Monitor load-generator CPU and event-loop lag (vusers.failed / ETIMEDOUT) and shard tests across distributed runners (AWS Fargate/Kubernetes Jobs) whenever a single Node worker exceeds 70% CPU.
