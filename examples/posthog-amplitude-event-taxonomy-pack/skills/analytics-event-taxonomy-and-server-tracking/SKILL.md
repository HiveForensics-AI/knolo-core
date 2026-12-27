---
name: analytics-event-taxonomy-and-server-tracking
description: Keep PostHog and Amplitude funnels accurate by enforcing Object-Action event schemas and firing revenue/conversion events from the backend.
---
# Product Analytics Taxonomy & Accuracy

## Event Design Rules
- Standardize every custom event name in `posthog` / Amplitude on past-tense **Object Action** (`order_completed`, `report_exported`, `subscription_upgraded`) with typed snake_case properties—never dynamically embed IDs or user text into event names.
- Track mission-critical business conversions (signups, paid upgrades, invoices, API usage) **server-side** rather than relying solely on browser JS, which ad blockers drop on 20–35% of developer/privacy-conscious users.
- Enforce a Git-reviewed tracking plan (or Amplitude Data / PostHog schema validation) and ban free-form ad-hoc property types that change from string to number across releases.
