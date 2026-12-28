---
name: envoy-ext-authz-header-clearing-and-body-caps
description: Prevent header-spoofing bypasses and Envoy OOMs in ext_authz by overwriting trusted identity headers and avoiding unnecessary request-body buffering.
---
# Header Hygiene & Body Buffering Limits

## Security & Memory
- Always use `headers_to_remove` (or `append_action: OVERWRITE_IF_EXISTS_OR_ADD`) in `OkHttpResponse` so client-supplied `x-user-id`, `x-tenant-id`, and `x-roles` headers are stripped and replaced strictly by verified authz claims—and ensure routes bypassing `ext_authz` still strip those internal headers at Envoy.
- Leave `with_request_body` **disabled** by default (or cap `max_request_bytes: 8192` with `allow_partial_message: true` only on HMAC-signed webhook routes) so file uploads never buffer gigabytes inside Envoy RAM or blow gRPC message limits.
- Set `clear_route_cache: true` only when `ext_authz` intentionally modifies headers used by Envoy's routing table.
