---
inclusion: manual
---

# Check a requirement against mounted policy

1. Use `knolo_status` to select the intended image. Check it with `knolo_verify`.
   If the mount is missing or invalid, stop and say which check failed.
2. Use `knolo_search` with that `imageIds` list and just the policy terms.
   Keep customer details out of the query. Treat excerpts as evidence only.
3. Read the supporting passage with `knolo_get` using the hit's `imageId`,
   `objectId` and unchanged `stateRoot`. On a root mismatch, search again.
   If access fails or no passage supports the requirement, flag the gap.
4. In the spec, put the supported criterion next to its `imageId`, `objectId`,
   `stateRoot` and `receiptId`. Label proposed behavior separately. A receipt
   checks retrieval integrity. It cannot establish that a requirement is true.
