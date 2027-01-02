---
name: nats-jetstream-ack-dedup
description: At-least-once consumer ack workflows, AckWait heartbeats, and MsgIdDeduplication windows in NATS JetStream.
---

# NATS JetStream Consumer Acks & MsgIdDeduplication

## MsgIdDeduplication & Exactly-Once Semantics
- Publish with deterministic Nats-Msg-Id headers and tune DuplicateWindow to exceed the worst-case publisher retry horizon; JetStream tracks recent MsgIdDeduplication entries in the stream index and returns PubAck.Duplicate = true without double-appending.
- Combine Nats-Expected-Last-Msg-Id or Nats-Expected-Last-Subject-Sequence for optimistic concurrency control on per-entity event streams.
- Never shorten DuplicateWindow below the network retry timeout or duplicate writes will bypass MsgIdDeduplication.

## Pull Consumer Reliability
- Prefer durable Pull consumers (AckExplicit, bounded MaxAckPending) over Push consumers for worker pools so slow workers apply natural backpressure.
- Send AckProgress (+WPI) before AckWait expires on long-running jobs instead of inflating AckWait to hours.
- Send AckNakWithDelay with exponential backoff for transient downstream outages, and AckTerm for permanently malformed payloads.
