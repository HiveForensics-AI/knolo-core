---
name: cdp-warehouse-sync-and-device-vs-cloud-mode
description: Speed up browser page loads and cut warehouse compute costs in RudderStack/Segment by routing destinations in Cloud Mode and tuning warehouse sync intervals.
---
# Cloud Mode Performance & Warehouse Operations

## Architecture & Cost
- Default downstream destinations to **Cloud Mode** (server-to-server delivery from CDP) rather than **Device Mode** (loading 15 heavy third-party JS SDKs in the browser) to protect Core Web Vitals, prevent ad-blocker loss, and centralize retries.
- Tune Warehouse Destination sync frequency intentionally (`30m–1h` vs `5m`) on Snowflake/BigQuery/Redshift to prevent constant micro-batch compute wakeups and table fragmentation.
- Monitor Destination delivery failure rates and configure alerting + replay procedures for expired OAuth/API tokens on CRM destinations.
