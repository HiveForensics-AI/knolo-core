---
name: apollo-router-auth-header-propagation
description: Secure federated GraphQL boundaries by verifying JWTs at Apollo Router, stripping untrusted client headers, and isolating subgraphs on internal mTLS.
---
# Federation Security Boundaries

## Zero-Trust Routing
- Validate client JWTs at the Apollo Router edge (`authentication.router.jwt`) and forward only explicitly allowlisted verified claims (`x-user-id`, `x-tenant-id`) while stripping any client-supplied internal headers.
- Never expose individual subgraph `/graphql` endpoints to the public internet—enforce network policies or mTLS so subgraphs accept traffic exclusively from the Router.
- Propagate W3C `traceparent` across Router -> Subgraphs so distributed traces show exact query-plan fetch spans.
