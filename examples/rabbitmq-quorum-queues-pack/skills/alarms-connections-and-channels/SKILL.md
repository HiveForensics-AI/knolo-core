# Broker Resource Alarms, Channel Hygiene, and Partition Recovery

RabbitMQ blocks ALL publishers cluster-wide the moment any node crosses its memory high watermark (`vm_memory_high_watermark`, default 40% of RAM) or free disk limit (`disk_free_limit`).

## Preventing broker-wide publisher freezes

- Set `disk_free_limit.absolute` safely above WAL + Raft log compaction spikes (at least `5GB`–`20GB` in production) and set explicit `x-max-length` / `x-max-length-bytes` with `x-overflow: reject-publish` on queues that must apply backpressure rather than filling broker disk.
- Reuse long-lived TCP connections and multiplex work over pooled AMQP channels — opening/closing a new TCP+TLS connection per published message destroys broker CPU and ephemeral port pools! Keep publishers and consumers on SEPARATE TCP connections so TCP flow-control backpressure on a publishing connection never stalls consumer `basic.ack` frames!
- Configure `cluster_partition_handling = pause_minority` (matching odd 3/5-node clusters) so a minority isolated node pauses cleanly instead of forming a split-brain island.
