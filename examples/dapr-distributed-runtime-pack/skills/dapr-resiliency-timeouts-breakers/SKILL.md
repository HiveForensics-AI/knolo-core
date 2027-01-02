# Dapr Declarative Resiliency Policies, Retries & Circuit Breakers

## Operational Rules
- Define explicit Dapr `Resiliency` CRDs attaching bounded timeouts, exponential-backoff retries, and circuit breakers to every service-invocation target, pub/sub broker, and state store instead of relying on unbounded defaults.
- Apply automatic retries strictly to idempotent reads or operations carrying an idempotency key; never blindly retry non-idempotent payment or ledger mutations without deduplication.
- Set `maxRetries` conservatively (for example 2–3 with jittered backoff) and align sidecar timeout budgets below upstream caller deadlines to avoid retry amplification storms.
- Monitor Dapr sidecar metrics (`dapr_resiliency_count`, `dapr_http_client_completed_count`) to detect open circuit breakers early.

## Verification Checklist
- Confirm every production namespace applies a reviewed `Resiliency` CRD covering apps and components.
- Test upstream fault injection in staging and verify the circuit breaker trips and recovers cleanly.\n