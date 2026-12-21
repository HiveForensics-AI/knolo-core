---
name: guarded-updates
description: Review guarded JSON Patch configuration changes and version preconditions.
---

# JSON Patch guarded configuration update

Review a proposed JSON Patch against a configuration snapshot. Operations execute in array order, so resolve each path against the result of earlier operations.

## Review procedure

1. Capture the exact base document and its version or ETag. Identify the fields the caller may change.
2. Check each operation's required members. A test requires a path and value, while move and copy require a from pointer.
3. Place a test on the expected current value before a replacement when the change depends on that value. Use an HTTP conditional request when the server supports version preconditions.
4. Evaluate against an isolated copy. Reject the proposed change if any operation fails. For HTTP PATCH, ensure the server applies the request atomically.
5. Record the base version, patch, result and reviewer decision. Avoid retaining secrets in evidence.

## Example

For a document with a timeout of 30, a test for 30 followed by replace with 45 prevents a stale value from silently passing the patch evaluation. A server-side version precondition also protects changes to other fields.

Source: RFC 6902 sections 3 through 5 and RFC 5789 section 2.
