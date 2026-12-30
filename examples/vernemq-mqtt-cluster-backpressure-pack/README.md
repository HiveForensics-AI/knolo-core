# VerneMQ Distributed MQTT Broker, Session Persistence & Fan-In Backpressure Knowledge Pack

Original Apache-2.0 engineering runbook covering VerneMQ Erlang clustering, LevelDB offline queue limits, shared subscriptions for backend consumers, and mTLS/ACL auth.

## Included Skills
- shared-subscriptions-and-queue-bounds - Shared Subscriptions & Bounded Session Queue Limits
- netsplit-handling-and-cluster-sizing - VerneMQ Netsplit Policy & Erlang VM Observability
- mtls-client-certs-and-webhook-acl-caching - mTLS Device Identity & Cached Webhook ACLs

## Verification Artifacts
- Pinned V5 Knowledge Image: verification/skills.v5 (sha256: 54795914fafef2aa93eacacc6c3ecad90d9da9dac1de185afc2afdd0d45de76b)
- Verified stateRoot: sha256-c64bbbae5e62c1381bd545ef8495333da388ea5bb04ec1e587476714908fe81c
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under verification/.

## Reproducible Commands
node examples/vernemq-mqtt-cluster-backpressure-pack/build.mjs
node examples/vernemq-mqtt-cluster-backpressure-pack/verify.mjs

## License
Apache-2.0 (see LICENSE).
