---
name: spark-gang-placeholders-and-timeouts
description: Configure YuniKorn taskGroups placeholders for Spark executors to eliminate driver starvation.
---
# Spark Gang Placeholders & Reservation Timeout Tuning

## Operational Guidance
- Annotate Spark driver pods with yunikorn.apache.org/task-groups defining driver plus minimum executor placeholders so YuniKorn reserves complete executor capacity before launching executors.
- Set sensible placeholderTimeoutInSeconds (for example 300s) and schedulingPolicyParameters=placeholderTimeoutInSeconds so unschedulable oversized jobs fail fast instead of holding idle placeholder pods.
