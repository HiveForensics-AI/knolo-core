# Deprecation, Sunset, and Expand-and-Contract Migrations

Use this checklist when retiring endpoints, changing field names, or rolling out a new API version without surprising consumers.

## Signaling deprecation in OpenAPI and HTTP

- Mark deprecated operations, parameters, and schema properties with `deprecated: true` in the OpenAPI document and state the replacement in the description.
- Emit the standard HTTP `Deprecation` header (RFC 9745, structured integer timestamp such as `Deprecation: @1767225600`) on responses from deprecated endpoints.
- Once a removal date is scheduled, also emit the HTTP `Sunset` header (RFC 8594, HTTP-date format such as `Sunset: Wed, 01 Jul 2027 00:00:00 GMT`) and a `Link` header with `rel="sunset"` or `rel="successor-version"` pointing to migration docs or the new route.
- Never remove an endpoint before its announced `Sunset` date, and never return a `Sunset` date in the past while still serving live traffic without alerting callers.

## Expand-and-contract field migrations

When renaming a field or changing its structure, split the rollout into three separate releases instead of one breaking change:

1. Expand: Add the new field alongside the old field in responses (dual-write) and accept either field in requests (prefer the new field when both are sent, or reject conflicting values cleanly).
2. Migrate: Mark the old field `deprecated: true`, announce the sunset timeline, and track active usage of the old field by client/token in server metrics.
3. Contract: Remove the old field only after the announced notice window ends and remaining callers have been contacted or migrated.

## Versioning and CI contract checks

- Keep version selection explicit and consistent (URL path prefix like `/v1/` or a documented version header), and avoid mixing undocumented breaking changes into an existing major version.
- Run automated OpenAPI diff checks in CI against the last released spec so unintended breaking changes fail pull requests before merge.
- Verify that every documented example payload in OpenAPI validates against its own schema and that live handler tests cover both current and deprecated fields during transition windows.
