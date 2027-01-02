---
name: pekko-dispatcher-isolation-and-serialization
description: Prevent Pekko/Akka cluster heartbeat starvation by isolating blocking JDBC calls on dedicated dispatchers and banning Java serialization.
---
# Dispatcher Isolation & Wire Serialization

## Stability Guardrails
- Never execute blocking JDBC/HTTP/file I/O on the default ForkJoinPool dispatcher—starving the default dispatcher delays cluster phi-accrual heartbeats and triggers false node downing; pin blocking calls to a dedicated `fixed-pool-size` blocking dispatcher.
- Disable Java serialization (`allow-java-serialization = off`) and configure version-tolerant Protobuf or Jackson CBOR/JSON serializers with explicit schema evolution rules.
- Bound actor mailboxes or use Pekko Streams with backpressure when ingesting spiky external feeds.
