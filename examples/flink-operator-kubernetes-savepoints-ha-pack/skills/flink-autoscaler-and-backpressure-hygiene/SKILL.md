---
name: flink-autoscaler-and-backpressure-hygiene
description: Adopt Flink Kubernetes Operator Autoscaler with conservative stabilization windows and Kafka partition alignment.
---
# Flink Operator Autoscaler Tuning & Partition Alignment

## Operational Guidance
- Enable the built-in Flink Kubernetes Operator Autoscaler with job.autoscaler.stabilization.interval (3-5m), target.utilization (0.7), and vertex.max-parallelism aligned cleanly to Kafka source partition counts.
- Monitor taskmanager_job_task_isBackPressured and outPoolUsage alongside consumer lag metrics so slow downstream sinks are throttled or scaled before RocksDB state balloons.
