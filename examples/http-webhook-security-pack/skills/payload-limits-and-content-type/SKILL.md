---
name: payload-limits-and-content-type
description: Enforce raw payload size caps, strict Content-Type checks, and safe JSON parsing for webhook endpoints.
---

# Payload Size Caps, Content-Type Checks, and Safe Parsing

## Core Rules

1. **Enforce a hard raw byte limit while streaming.** Do not trust the `Content-Length` header alone (chunked transfer encoding omits it, and clients can lie). Count incoming bytes on the stream and abort with `413 Payload Too Large` as soon as the limit (for example, 256 KB or 1 MB) is exceeded.
2. **Validate `Content-Type` strictly.** Require `application/json` (allowing an optional `; charset=utf-8` parameter) before parsing JSON payloads, and return `415 Unsupported Media Type` for unexpected media types.
3. **Guard against prototype pollution and deeply nested JSON.** After parsing, reject or strip dangerous own keys (`__proto__`, `constructor`, `prototype`) when merging into plain objects, and validate payloads against a strict schema (for example, Zod `.strict()` or JSON Schema with `additionalProperties: false`).
4. **Respond quickly and process asynchronously.** Verify signature, timestamp, size cap, and idempotency key inline, enqueue the verified event onto a durable job queue, and return `202 Accepted` (or `200 OK`) within 1–2 seconds so senders do not time out and trigger duplicate retries.
5. **Sanitize logs and error responses.** Never log raw `Authorization`, `Cookie`, or signing-secret values, and return generic `400` / `401` error messages without stack traces or internal file paths.

## Verification Checklist

- A streaming body exceeding the byte ceiling terminates with `413` before buffering the full payload in memory.
- `text/plain` or `application/x-www-form-urlencoded` requests to a JSON webhook endpoint return `415`.
- A payload containing `{"__proto__": {"isAdmin": true}}` does not mutate `Object.prototype`.
