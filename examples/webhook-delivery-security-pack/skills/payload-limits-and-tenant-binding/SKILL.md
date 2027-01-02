---
name: payload-limits-and-tenant-binding
description: Enforce strict payload size caps, content-type validation, header sanitization, and tenant/environment binding on webhooks.
---

# Payload Limits, Header Hygiene, and Tenant Binding

## Hazard

Unbounded body buffering lets an unauthenticated caller exhaust server RAM
before signature verification even runs. Accepting unsigned test-mode events on
a production endpoint, failing to bind an event's account/tenant identifier to
the registered endpoint secret, or copying user-supplied custom headers without
CRLF sanitization leads to cross-tenant data corruption and header injection.

## Rules

1. Enforce a strict raw byte limit (for example 256 KiB to 1 MiB) while
   streaming the request body, aborting with `413 Payload Too Large` before
   accumulating unbounded memory.
2. Validate `Content-Type` strictly (for example `application/json` media type
   ignoring charset parameters) and parse JSON only after signature
   verification succeeds.
3. Bind every webhook secret to a specific `(tenantId, environment)` record and
   assert that the payload's account/tenant ID and mode (`livemode` vs test)
   match the endpoint configuration that verified the signature.
4. Strip or reject CR (`\r`) and LF (`\n`) characters and forbidden hop-by-hop
   names (`Host`, `Content-Length`, `Transfer-Encoding`) in any tenant-supplied
   outbound webhook headers.
5. Never log raw signing secrets, `Authorization` headers, or full signature
   headers in structured logs or dead-letter payloads; log only event ID,
   endpoint ID, HTTP status, latency, and verification error code.

## Checklist

- [ ] Streaming byte cap aborts oversized webhook bodies with `413` prior to HMAC check.
- [ ] JSON parsing happens strictly after signature and replay-window verification.
- [ ] Event tenant/account and live-vs-test mode are checked against the matched endpoint secret.
- [ ] Outbound custom headers reject CRLF injection and reserved transport header names.
- [ ] Logs exclude raw webhook secrets and authorization/signature header values.
