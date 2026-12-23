# Object, Function, and Property Authorization (API1, API3, API5)

Use this checklist whenever an API endpoint accepts an object identifier, updates a record from a request body, or serves administrative operations.

## Broken Object Level Authorization (API1:2023)

- Derive tenant and owner scope from the authenticated server-side session or verified token claims, never from request headers, query strings, or body fields such as `tenant_id` or `owner_id`.
- Enforce ownership inside the data-access query predicate (`WHERE id = $1 AND tenant_id = $2`) rather than fetching by primary key and filtering in application middleware where an early return or secondary route can bypass it.
- Treat UUIDv4 identifiers as non-enumerable but never as an authorization control; leaked URLs, referrer logs, and shared exports still expose UUIDs.
- Test cross-tenant access on every HTTP method including `HEAD`, `PATCH`, `DELETE`, batch endpoints, export jobs, and WebSocket subscription channels.

## Broken Object Property Level Authorization (API3:2023)

- Split database models from API response DTOs and input schemas so internal fields (`role`, `is_admin`, `stripe_customer_id`, `password_hash`, `internal_notes`) are never serialized accidentally or bound via mass assignment.
- Reject unknown properties strictly on write schemas (`additionalProperties: false`) instead of silently stripping or forwarding them into ORM `update(req.body)` calls.
- Apply field-level visibility checks per principal role on GraphQL resolvers and sparse-fieldset parameters (`?fields=`).

## Broken Function Level Authorization (API5:2023)

- Default-deny every route group and attach explicit capability checks (`admin:billing:write`) at the router/controller boundary; never rely on UI hiding or `/internal/*` path naming conventions.
- Verify HTTP method allowlists explicitly so sending `PUT` or `DELETE` to a `GET`-only handler cannot reach an unprotected framework fallback.
