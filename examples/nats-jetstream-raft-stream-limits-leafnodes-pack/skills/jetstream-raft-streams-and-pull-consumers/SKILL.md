---
name: jetstream-raft-streams-and-pull-consumers
description: Deliver reliable at-least-once messaging across microservices without consumer overload.
---
# JetStream R3/R5 Stream Sizing & Pull Consumer Backpressure

## Operational Guidance
- Use R=3 or R=5 file-backed JetStream streams with explicit max_bytes and max_age caps, and prefer durable pull consumers with max_ack_pending and ack_wait matched to worker processing time.
- Keep Raft stream count bounded by multiplexing related subjects into one stream with subject wildcards rather than creating thousands of tiny streams.
