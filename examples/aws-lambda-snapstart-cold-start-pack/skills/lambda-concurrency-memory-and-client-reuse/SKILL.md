---
name: lambda-concurrency-memory-and-client-reuse
description: Optimize Lambda latency and protect downstream databases by initializing clients outside the handler, power-tuning RAM/vCPU, and capping concurrency.
---
# Concurrency & Performance Tuning

## Runtime Discipline
- Initialize AWS SDK clients, HTTP keep-alive agents, and DB pools in global/module scope (outside the handler) so warm invocations reuse TCP/TLS connections.
- Set **Reserved Concurrency** on non-critical batch/queue Lambdas so a traffic burst cannot consume the account-wide concurrency quota (1,000 default) or overwhelm downstream RDS connections.
- Use AWS Lambda Power Tuning to pick the optimal memory tier (CPU scales linearly with memory up to 1,769 MB = 1 full vCPU, often making 1024 MB cheaper and faster than 256 MB).
