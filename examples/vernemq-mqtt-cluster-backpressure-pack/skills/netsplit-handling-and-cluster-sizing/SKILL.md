---
name: netsplit-handling-and-cluster-sizing
description: Configure VerneMQ cluster consistency flags and monitor Erlang scheduler/message-queue metrics during netsplits.
---
# VerneMQ Netsplit Policy & Erlang VM Observability

## Operational Guidance
- Decide explicitly between availability (allow_register_during_netsplit = on for telemetry) and strict single-session consistency (off for command/control), and keep cluster sizes odd and compact behind a sticky TCP/TLS load balancer.
- Scrape VerneMQ /metrics for vmq_queue_message_drop, vmq_netsplit_detected, and Erlang memory/process limits (vm.args +P and +Q) to spot slow consumers before broker nodes enter swap.
