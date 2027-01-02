# MQTT Broker QoS 1/2 Delivery, Retained-Message Hygiene & Persistent Sessions Knowledge Pack

IoT messaging architecture guidelines for Mosquitto/EMQX MQTT 5.0 sessions, QoS idempotency, retained-message cleanup, and TLS client certificate ACLs.

## Included Skills
- `mqtt-qos-levels-and-session-expiry` - QoS 1 Idempotency, MQTT 5.0 Session Expiry & Inflight Queue Bounds
- `mqtt-retained-messages-and-lwt` - Retained-Message Hygiene, Last Will (LWT) Presence & Topic Hierarchy Design
- `mqtt-tls-mtls-and-topic-acls` - Per-Device mTLS Certificates, ClientID-Scoped ACLs & Connection Rate Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: d70fcec0e8b95091d527a63e273e587b8686199285f1882772e65441dfa15670`)
- Verified `stateRoot`: `sha256-83ea5bff7f38c54bc59d285f1a627644819f0d8026bc0b921131aa3fd530d55a`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/mosquitto-emqx-mqtt-qos-retained-pack/build.mjs
node examples/mosquitto-emqx-mqtt-qos-retained-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
