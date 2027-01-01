---
name: memory-limiter-and-batch-ordering
description: Prevent OTel Collector OOM crashes during sudden microservice error/trace storms.
---
# Mandatory memory_limiter First Processor & Batch Sizing

## Operational Guidance
- Always place memory_limiter as the FIRST processor in every OTel Collector pipeline (followed by k8sattributes/transform and batch last) with limit_mib set ~80% of container memory limit.
- Configure exporter sending_queue with persistent file_storage (or bounded queue_size) and retry_on_failure so backend blips do not exhaust Collector RAM.
