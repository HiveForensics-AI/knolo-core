---
name: dagman-rescue-dags-and-queue-hygiene
description: Run multi-thousand-task scientific pipelines resiliently with automatic checkpoint recovery.
---
# DAGMan Rescue Workflows & Schedd Spool Hygiene

## Operational Guidance
- Use HTCondor DAGMan with RETRY, MAXJOBS, and automatic Rescue DAG files so transient worker preemptions resume cleanly without recomputing completed stages.
- Monitor condor_q -hold, condor_q -better-analyze, and schedd spool disk usage to clear abandoned held jobs.
