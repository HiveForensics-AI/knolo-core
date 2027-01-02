---
name: shopify-graphql-cost-throttle-and-bulk
description: Avoid Shopify THROTTLED errors and API deprecations by reading extensions.cost.throttleStatus, pinning quarterly API versions, and using Bulk Operations for catalog syncs.
---
# Shopify Admin GraphQL Throttling & Versioning

## API Integration Rules
- Migrate off deprecated REST Admin resources onto the **GraphQL Admin API**, pinning an explicit quarterly release (`2026-10`, `2027-01`) and monitoring `X-Shopify-API-Deprecated-Reason` headers in `shopify`.
- Inspect `extensions.cost.throttleStatus` (`currentlyAvailable`, `restoreRate`, `requestedQueryCost`) on every response: request only needed fields/page sizes (`first: 50`, not nested `first: 250` inside `first: 250`) and dynamically pace workers before hitting `THROTTLED`.
- Use asynchronous **Bulk Operations** (`bulkOperationRunQuery` / `bulkOperationRunMutation`) returning JSONL files for initial catalog/order backfills instead of paginating 100k items sequentially.
