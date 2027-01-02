---
name: cdp-tracking-plans-and-violation-routing
description: Prevent dirty event properties from polluting analytics and ad tools in RudderStack/Segment by enforcing versioned Tracking Plans and routing violations cleanly.
---
# CDP Tracking Plan Enforcement

## Schema Governance
- Maintain a Git-versioned JSON Schema Tracking Plan enforced at the `rudderstack` / Segment ingestion edge: emit alerts or drop/quarantine unexpected unplanned events and type mismatches before they break Snowflake/BigQuery column types or downstream Braze/HubSpot automations.
- Always include a deterministic `messageId` (UUID) on server-side `track`/`identify` calls so SDK retries deduplicate cleanly across the 24h+ ingestion window.
- Separate `dev` / `staging` / `prod` CDP workspaces and write keys completely so QA test traffic never contaminates production ad conversions or CRM records.
