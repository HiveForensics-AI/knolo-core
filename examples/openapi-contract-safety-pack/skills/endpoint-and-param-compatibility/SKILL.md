# Endpoint, Parameter, and Media Type Compatibility

Use this checklist to catch transport-level breaking changes outside JSON body schemas.

## Paths and HTTP methods

- Removing an endpoint, renaming a path segment, or changing the HTTP method (`POST` to `PUT`, `GET` to `POST`) is a breaking change.
- Changing whether a path expects or strips a trailing slash can break strict proxies and signed request middleware.
- Reordering path templates can introduce routing shadows (for example adding `/items/{id}` alongside `/items/export` in routers that match declaration order).

## Query, path, header, and cookie parameters

- Adding a new `required: true` query, header, or cookie parameter breaks every existing caller.
- Changing a parameter's `in` location (moving a filter from `query` to `header`) or renaming it is breaking.
- Changing serialization settings (`style`, `explode`, `allowReserved`) changes wire encoding for arrays and objects (for example `?tag=a&tag=b` vs `?tag=a,b`) and breaks existing clients.
- Changing default values for omitted optional query parameters (such as default sort order or default page size) silently changes client behavior even when the schema stays valid.
- Tightening path parameter validation (for example switching `{id}` from arbitrary string to strict UUID) breaks callers passing legacy IDs.

## Status codes and media types

- Changing a success status code (for example `200` to `201` or `204`, or `200` to `202` async) breaks clients checking an exact status code or expecting a response body.
- Removing an accepted request `Content-Type` (such as `application/x-www-form-urlencoded` or `application/json`) or changing the default response `Content-Type` breaks strict HTTP clients.
- Adding a new `2xx` or `3xx` response code on an existing operation requires checking client retry and redirect logic.
- Removing or renaming response headers that callers rely on (`ETag`, `Location`, `Retry-After`, `X-Request-Id`, rate-limit headers) is a contract break.
- Changing `Content-Encoding` behavior without honoring the client `Accept-Encoding` header breaks parsers that do not decompress responses.
