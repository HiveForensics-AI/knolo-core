# Resolver Authorization, IDOR, and DataLoader Isolation

## Hazard

Checking authentication only at the HTTP gateway or root `Query` field leaves nested object graphs, Relay `node(id: ID!)` lookups, and mutations exposed to Broken Object Level Authorization (BOLA / IDOR). In addition, sharing a `DataLoader` instance across requests or caching authorization decisions by object ID alone can leak private records across tenants.

## Checklist

1. **Authorize in the business-logic / service layer**: Enforce viewer permissions on every record fetch and mutation regardless of which GraphQL path reached the resolver (`Query.order`, `User.orders`, or `node(id)`).
2. **Per-request DataLoader instantiation**: Construct fresh `DataLoader` instances inside the per-request GraphQL context. Never share a `DataLoader` cache across different authenticated viewers or HTTP requests.
3. **Scope batch loader keys by tenant**: When batching database lookups inside a `DataLoader`, include the authenticated tenant or organization ID in the SQL/query predicate so a forged foreign ID can never hydrate another tenant's row.
4. **Field-level authorization on sensitive fields**: Guard PII and billing fields (such as `email`, `taxId`, `apiKeys`) inside their field resolvers or schema directives—do not rely on clients omitting those fields from queries.
5. **Relay global IDs are not secrets**: Base64-encoded Relay IDs (such as `Order:42`) are trivially decoded and forged. Always validate ownership after decoding.

## Verification

- Request another tenant's object ID through both a direct root query and `node(id)`; confirm both return an authorization error or `null` without leaking existence metadata.
- Run two concurrent requests with different viewer tokens targeting the same entity ID and confirm `DataLoader` does not cross-serve cached data.
