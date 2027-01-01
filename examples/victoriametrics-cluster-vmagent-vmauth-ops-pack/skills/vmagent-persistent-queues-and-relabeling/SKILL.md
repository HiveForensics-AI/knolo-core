---
name: vmagent-persistent-queues-and-relabeling
description: Collect millions of metrics reliably with minimal RAM and survive storage maintenance.
---
# vmagent Disk-Backed Remote-Write Queues & Stream Aggr

## Operational Guidance
- Run vmagent with -remoteWrite.tmpDataPath on persistent SSD and -remoteWrite.maxDiskUsagePerURL so network outages buffer cleanly on disk without OOMing collectors.
- Use vmagent -remoteWrite.streamAggr.config and relabeling to drop or pre-aggregate ultra-high-cardinality histograms before ingestion.
