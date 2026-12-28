---
name: glue-autoscaling-dpu-and-flex-execution
description: Cut AWS Glue ETL spend 35-60% by enabling --enable-auto-scaling, Flex execution class for non-urgent batch jobs, and matching G.1X/G.2X worker memory.
---
# AWS Glue Compute & FinOps Controls

## Cost & Scaling Rules
- Enable `--enable-auto-scaling=true` with a bounded `--NumberOfWorkers` ceiling on every `aws-glue` Spark 4.0/5.0 job so Glue releases executors automatically after heavy shuffle stages instead of holding max DPUs through final single-threaded writes.
- Use **Glue Flex Execution** (`--execution-class=FLEX`) on non-time-critical batch ETL and historical backfills to save ~34% on DBU costs.
- Always set an explicit `--Timeout` (e.g. `60`–`120` min, never the default 2,880 min = 48 hours!) so a deadlocked JDBC/API call cannot burn 48 hours of DPU charges.
