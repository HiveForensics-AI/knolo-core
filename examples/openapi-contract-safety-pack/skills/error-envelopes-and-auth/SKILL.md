# Error Envelopes and Auth Contract Safety

Use this checklist to keep API error handling and authentication predictable across releases.

## RFC 9457 Problem Details error envelopes

Standardize error responses on `application/problem+json` (RFC 9457, which obsoletes RFC 7807) and define a reusable `ProblemDetails` schema under `components.schemas`.

- Include standard fields: `type` (stable URI reference identifying the problem kind), `title` (short human summary that does not vary per occurrence), `status` (HTTP status code), `detail` (specific explanation for this occurrence), and `instance` (URI or request trace reference).
- Keep `type` URIs and machine-readable error codes stable once published. Changing an error code string or moving fields inside an error envelope breaks automated client retry and recovery branches.
- For `400` or `422` validation failures, include a structured extension array (for example `errors: [{ pointer, message }]` using JSON Pointer paths) so clients can highlight failing inputs without parsing prose.
- Never expose stack traces, SQL errors, internal hostnames, or raw secret material in `detail` or extension fields.
- Document `400`, `401`, `403`, `404`, `409`, `422`, `429`, and `500` responses explicitly in OpenAPI, including `Retry-After` on `429` and `503`.

## Authentication and authorization changes

- Distinguish `401 Unauthorized` (missing, expired, or invalid credentials) from `403 Forbidden` (valid credentials lacking permission or scope). Include a `WWW-Authenticate` header on `401` responses.
- Adding a required security scheme or a new required OAuth scope to an existing endpoint breaks already-issued tokens. Introduce new scopes on new endpoints or make them optional during a migration window.
- Never move credentials into query strings (`in: query`), where tokens leak into access logs, browser history, and proxy caches.
- Document webhook signature verification headers, timestamp tolerance windows, and key rotation support when exposing outbound webhook callbacks in OpenAPI `webhooks`.
