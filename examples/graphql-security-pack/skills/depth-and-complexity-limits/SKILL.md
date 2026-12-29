# Query Depth, Complexity, and Alias Amplification Limits

## Hazard

GraphQL allows clients to compose arbitrarily nested selections across cyclic object types (for example `user -> friends -> friends -> posts -> author`) and repeat expensive fields hundreds of times using aliases in a single HTTP request. Without pre-execution AST validation, one unauthenticated or low-privilege request can exhaust CPU, memory, and database connection pools.

## Checklist

1. **Maximum query depth**: Reject any operation whose selection depth exceeds a strict bound (typically 6 to 10 levels) during AST validation before resolvers execute. Count inline fragments and named fragment spreads toward depth, and reject cyclic fragment definitions.
2. **Static cost / complexity analysis**: Assign per-field weights and list multipliers (for example `first` / `limit` arguments capped at a hard maximum such as 100). Abort execution when total estimated cost exceeds the server budget.
3. **Alias count cap**: Limit the number of aliased fields per operation (for example 25 to 50) so attackers cannot multiply an expensive resolver (`a1: search(...), a2: search(...)`) inside one query that bypasses HTTP request-rate limits.
4. **Directive and token limits**: Cap total parser tokens, document byte size, and repeated directives per node to prevent parser-level denial of service before validation rules even run.
5. **Execution timeouts**: Enforce a server-side deadline on resolver execution and propagate cancellation signals (`AbortSignal` / context deadline) to downstream database and HTTP calls.

## Verification

- Send a 15-level cyclic query and confirm the server rejects it at validation time with zero resolver invocations.
- Send a query with 100 aliases on a single field and confirm it is rejected before execution.
- Confirm list arguments without an explicit limit default to a small page size and reject values above the maximum cap.
