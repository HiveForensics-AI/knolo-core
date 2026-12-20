---
name: patch-failure-triage
description: Diagnose JSON Patch failures using reproducible local evidence.
---

# JSON Patch failure triage

Use this worksheet to diagnose failed partial updates without replaying a write against production.

## Review procedure

1. Preserve the request media type, response status, sanitized patch and base revision.
2. Verify the body is an array of operations. Each operation needs an op and path. Check required value or from members for the selected operation.
3. Reproduce locally against the same base document. Stop at the first failed operation and inspect the intermediate state.
4. Distinguish malformed input, missing paths and failed test comparisons. Check the service's documented error mapping and conditional-request behavior.
5. After a failure, verify the stored resource remains unchanged for an HTTP PATCH request. Escalate any partial write with a minimal synthetic reproduction.

## Regression cases

Include an array insertion that shifts later indices, a missing parent, an escaped member name, a failed test and a successful conditional update. Compare expected and observed state.

Source: RFC 6902 sections 3 through 5 and RFC 5789 section 2.
