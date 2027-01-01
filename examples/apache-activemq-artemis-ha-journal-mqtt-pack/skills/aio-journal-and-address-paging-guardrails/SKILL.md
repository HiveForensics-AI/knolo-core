---
name: aio-journal-and-address-paging-guardrails
description: Maximize persistent broker throughput while preventing OOM crashes on slow consumers.
---
# Linux libaio Journal Tuning & Address Paging Limits

## Operational Guidance
- Use ASYNCIO journal type on Linux with libaio installed and run artemis perf-journal to calibrate journal-buffer-timeout for your NVMe/SSD latency.
- Configure global-max-size and address-full-policy=PAGE (with max-read-page-bytes/messages) so stalled queues spill safely to disk instead of exhausting JVM heap.
