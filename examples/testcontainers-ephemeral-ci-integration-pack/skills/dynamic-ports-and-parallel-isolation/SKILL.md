---
name: dynamic-ports-and-parallel-isolation
description: Bind random ephemeral host ports and isolate per-suite schemas/topics for lock-free parallel test execution.
---
# Dynamic Port Mapping & Parallel Suite Isolation

## Operational Guidance
- Never hardcode host port bindings in Testcontainers; always query getMappedPort() and wire it into test clients dynamically so parallel CI jobs and local dev databases never collide.
- Share one container per test module (for example one PostgreSQL or Kafka container) while isolating each test case inside a rolled-back transaction, unique schema, or unique topic name to cut CI runtime by 5-10x.
