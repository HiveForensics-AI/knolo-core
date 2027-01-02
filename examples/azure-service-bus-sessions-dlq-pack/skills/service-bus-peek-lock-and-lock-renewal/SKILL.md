---
name: service-bus-peek-lock-and-lock-renewal
description: Prevent duplicate processing and ServiceBusError LockLost failures in Azure Service Bus using Peek-Lock mode, auto lock renewal, and idempotent handlers.
---
# Azure Service Bus Peek-Lock & Lock Renewal

## Settlement Invariants
- Always consume critical `service-bus` queues/subscriptions in **Peek-Lock** mode (never `ReceiveAndDelete`, which permanently loses messages if a worker crashes mid-processing) and call `CompleteMessageAsync` only after durable commit.
- Set queue `LockDuration` (`1–5 minutes`) and SDK `MaxAutoLockRenewalDuration` comfortably above worst-case processing time, keeping `PrefetchCount` modest (or `0` for slow jobs) so prefetched messages do not expire their locks while waiting in local memory.
- Guard handlers with idempotency keys because network blips during `Complete` can trigger redelivery.
