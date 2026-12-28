---
name: dataproc-efm-spot-workers-and-autoscaling
description: Cut Dataproc compute bills 60-70% safely by running Spot secondary workers with Enhanced Flexibility Mode (EFM) and graceful YARN decommissioning.
---
# Spot Workers & Enhanced Flexibility Mode

## Cost & Resilience
- Pair a small pool of on-demand Primary Workers (holding HDFS/shuffle metadata) with a large autoscaled pool of **Spot/Preemptible Secondary Workers** (`--secondary-worker-type=spot`) and enable **Enhanced Flexibility Mode (`dataproc:efm.spark.shuffle=primary-worker`)** so Spot preemptions never lose shuffle files and trigger cascading stage retries.
- Configure an explicit Dataproc **Autoscaling Policy** with `gracefulDecommissionTimeout` (`15m–1h`) and `scaleDownFactor` conservative enough to avoid killing executors mid-stage.
- Keep secondary worker ratio sensible (`<= 70–80%` of total cores) on tight-SLA pipelines.
