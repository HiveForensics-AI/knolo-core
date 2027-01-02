---
name: upstash-rest-pipelining-and-commands
description: Minimize Upstash per-command billing and tail latency with HTTP pipelines, Lua scripts, and bounded key TTLs.
---
# Upstash REST Pipelining, Command Budgeting & Multi-Region Reads

## Serverless Redis Hygiene
- Batch multi-key reads and writes into a single `redis.pipeline()` or `MGET`/`MSET` HTTP request to eliminate sequential edge-to-Redis round trips and halve billable commands.
- Keep `readYourWrites: true` enabled on Global databases when sessions or feature flags require immediate post-write visibility across read replicas.
