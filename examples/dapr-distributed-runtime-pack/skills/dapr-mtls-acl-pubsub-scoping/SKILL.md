# Dapr mTLS Access Control & Pub/Sub Component Scoping

## Operational Rules
- Keep Dapr Sentry mTLS enabled cluster-wide with short leaf certificate TTLs (24h default) and enforce default-deny `accessControl` policies in Dapr `Configuration` CRDs specifying allowed `appId` callers and HTTP/gRPC operations.
- Scope every Dapr `Component` manifest with explicit `scopes: [<app-id>]` plus `publishingScopes` and `subscriptionScopes` on pub/sub brokers so compromised services cannot publish to or subscribe from unauthorized topics.
- Configure dead-letter topics (`deadLetterTopic`) on every subscription so poison messages do not block partition consumption in infinite retry loops.
- Restrict the Dapr sidecar API token (`dapr.io/app-api-token`) and disable unused APIs via `apiAccessControl` to minimize sidecar attack surface.

## Verification Checklist
- Audit all `Component` manifests in CI to ensure every component declares explicit `scopes`.
- Confirm unauthorized `appId` service invocations are denied by Dapr `accessControl` policies.\n