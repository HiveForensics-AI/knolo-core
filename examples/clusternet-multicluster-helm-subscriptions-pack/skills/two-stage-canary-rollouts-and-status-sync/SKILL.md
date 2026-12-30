---
name: two-stage-canary-rollouts-and-status-sync
description: Roll out fleet updates across labeled canary child clusters first and monitor Description/HelmRelease status.
---
# Canary Cluster Rings & Fleet Sync Observability

## Operational Guidance
- Label child clusters into progressive rollout rings (ring=canary, ring=wave1, ring=wave2) and validate Clusternet Description and HelmRelease status conditions cleanly on canary clusters before widening Subscription selectors.
- Monitor clusternet-agent heartbeat conditions and hub queue depths via Prometheus so offline edge clusters are surfaced clearly without blocking healthy sibling cluster syncs.
