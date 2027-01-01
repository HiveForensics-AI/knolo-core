---
name: socket-thread-affinity-and-heartbeats
description: Eliminate undefined behavior from cross-thread socket sharing and detect half-open TCP links.
---
# Thread Ownership Rules & Dead-Peer Heartbeats

## Operational Guidance
- Never share a single ZMQ socket across OS threads; share one zmq::context_t and pass messages between threads via inproc:// sockets.
- Configure ZMQ_HEARTBEAT_IVL, ZMQ_HEARTBEAT_TIMEOUT, ZMQ_HEARTBEAT_TTL, and ZMQ_RECONNECT_IVL_MAX so silent NAT/firewall timeouts recover automatically.
