# Kafka Schema Registry Avro/Protobuf BACKWARD Compatibility & Subject Naming Strategies Knowledge Pack

Event-driven contract governance for Confluent/Apicurio Schema Registry compatibility modes, safe Avro/Protobuf evolution, and CI schema breaking checks.

## Included Skills
- `schema-registry-compatibility-and-evolution` - BACKWARD/FULL_TRANSITIVE Compatibility, Avro Defaults & Upgrade Ordering
- `schema-registry-subject-naming-and-ci` - TopicNameStrategy vs TopicRecordNameStrategy & CI Pre-Registration
- `schema-registry-wire-format-and-dlq` - 5-Byte Magic Wire Header, DeserializationException DLQ & Local Schema Caching

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: fdfbdb1133ae9afd2cf82f3572bb2b32ca8d75b70eb535c2a31176d260814c0f`)
- Verified `stateRoot`: `sha256-82cc37e9ac04a6b125f34b121d4f4554c5944232b255b1c72ac73a4c7b48b032`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/kafka-schema-registry-avro-compat-pack/build.mjs
node examples/kafka-schema-registry-avro-compat-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
