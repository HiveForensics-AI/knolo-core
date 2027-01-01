---
name: reactor-event-bus-and-returner-hygiene
description: Avoid reactor feedback loops and tune Salt Master worker_threads for large minion fleets.
---
# Event Bus Reactors & Master Worker Sizing

## Operational Guidance
- Keep Salt Reactor SLS templates lightweight and idempotent—never invoke heavy synchronous state.highstate loops directly on noisy minion start events.
- Size worker_threads and zmq_backlog according to minion count and monitor salt-run manage.status for disconnected hosts.
