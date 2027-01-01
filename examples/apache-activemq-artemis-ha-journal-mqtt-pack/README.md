# Apache ActiveMQ Artemis HA Replication, AIO Journal Tuning, Paging & MQTT/AMQP Security Pack

Original Apache-2.0 engineering runbook covering ActiveMQ Artemis replicated HA pairs, libaio journal tuning, address paging guardrails, and RBAC/TLS broker hardening.

## Included Skills
- `aio-journal-and-address-paging-guardrails` - Linux libaio Journal Tuning & Address Paging Limits
- `ha-replicated-quorum-and-split-brain-guards` - Replicated HA Pairs & Quorum Split-Brain Prevention
- `tls-acceptors-rbac-and-dlq-hygiene` - TLS Acceptors, Address RBAC & DLQ/Expiry Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 613dca2a47236d99520c90a684d8fea91e416679db21bef73211892f21d7f872`)
- Verified `stateRoot`: `sha256-9e3ae6d24ddc14386e40bd9b10e617fe55333c71c4ccde26970eb2b88149f668`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/apache-activemq-artemis-ha-journal-mqtt-pack/build.mjs
node examples/apache-activemq-artemis-ha-journal-mqtt-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
