# Resolver Injection, CSRF, and Subgraph SSRF Boundaries

## Hazard

GraphQL type validation guarantees argument shapes (for example `String!` or `Int!`), not that string values are safe for SQL, NoSQL, shell commands, or outbound HTTP requests. Furthermore, GraphQL servers that accept `GET` mutations or `application/x-www-form-urlencoded` / `text/plain` POST bodies without CSRF checks allow cross-site web pages to trigger authenticated state changes using ambient browser cookies.

## Checklist

1. **Parameterize all backend queries**: Pass GraphQL variables into prepared SQL statements or typed ORM builders. Never interpolate GraphQL strings into raw SQL, MongoDB `$where` operators, or shell commands.
2. **Enforce CSRF-safe content types and methods**: Reject mutations over HTTP `GET`. Require `Content-Type: application/json` (never `text/plain` or `application/x-www-form-urlencoded`) and enforce a custom non-simple header (such as `Apollo-Require-Preflight: true` or `X-Requested-With`) when cookie authentication is used so browsers must pass CORS preflight.
3. **Validate custom scalars and URL inputs**: If a resolver fetches a user-supplied URL (webhooks, avatar imports, federation links), resolve DNS and block loopback, link-local (`169.254.169.254`), RFC 1918 private ranges, and non-HTTP(S) schemes before connecting, and re-validate on every HTTP redirect.
4. **Isolate federated subgraphs**: Authenticate router-to-subgraph traffic with mTLS or signed service tokens and prevent direct public internet access to internal subgraphs so clients cannot bypass gateway auth or complexity rules.

## Verification

- Attempt a mutation via HTTP `GET` and via `POST` with `Content-Type: text/plain`; confirm both are rejected with `405` or `415`.
- Pass a SQL-injection payload (such as `' OR '1'='1`) in a filter variable and confirm it is treated strictly as a literal string parameter.
