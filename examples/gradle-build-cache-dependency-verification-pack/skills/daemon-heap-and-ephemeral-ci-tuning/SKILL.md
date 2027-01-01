---
name: daemon-heap-and-ephemeral-ci-tuning
description: Prevent OOM kills in containerized Gradle CI runners.
---
# CI Daemon Lifecycle & JVM Metaspace Sizing

## Operational Guidance
- Pass --no-daemon on single-shot ephemeral CI containers (keeping daemon enabled on persistent runners) and set org.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=768m.
- Capture Gradle Build Scans or --profile HTML reports when diagnosing slow annotation processors or test task bottlenecks.
