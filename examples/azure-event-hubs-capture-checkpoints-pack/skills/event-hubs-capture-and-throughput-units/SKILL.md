---
name: event-hubs-capture-and-throughput-units
description: Archive Azure Event Hubs streams effortlessly to ADLS Gen2 with native Capture and avoid throttling via Auto-Inflate Throughput Units.
---
# Native Capture & Capacity Management

## Operations
- Enable native **Event Hubs Capture** (streaming directly into ADLS Gen2 / Blob Storage as Avro/Parquet by time/size window) for audit/data-lake archival instead of maintaining custom archival consumer clusters.
- Enable **Auto-Inflate** on Standard namespaces with an explicit `MaximumThroughputUnits` cap (scaling TUs up automatically during spikes; note Auto-Inflate does not auto-scale back down, so monitor/rightsize post-spike).
- Alert on `ThrottledRequests > 0`, `ServerErrors > 0`, and rising consumer checkpoint lag (`LastEnqueuedSequenceNumber - CheckpointedSequenceNumber`).
