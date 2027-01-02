---
name: billing-handbook
description: Derived regional support billing handbook citing upstream policy and SLA packs (Apache-2.0).
license: Apache-2.0
---

# Regional Support Billing Handbook (Derived Pack)

This derived pack provides local desk procedures for support agents and cites two immutable upstream packs via Knolo composition:

- Upstream pack `refund-policy`: canonical annual 30-day and monthly 14-day refund eligibility windows.
- Upstream pack `escalation-sla`: Tier-2 approval thresholds and outage credit escalation rules.

Local handbook rule: when a customer requests a refund after day 30 during a verified outage, cite both upstream packs and route the ticket to the Tier-2 billing queue with the composition attestation attached.
