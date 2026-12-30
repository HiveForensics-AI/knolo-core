---
name: drf-queues-and-reclaim-actions
description: Tune Volcano Queue weight, capability, and proportion/drf plugins for multi-tenant GPU fairness.
---
# Dominant Resource Fairness (DRF) Queues & Reclaim Hygiene

## Operational Guidance
- Define Volcano Queues with explicit weight, guarantee, and capability ceilings, pairing the proportion and drf plugins with reclaimable=true so under-utilized queues lend spare nodes cleanly.
- Keep action ordering predictable in volcano-scheduler-configmap (enqueue, allocate, backfill, reclaim, preempt) and test any plugin tweak in a staging cluster before touching production.
