# Quarkus & GraalVM Native Image Reflection Metadata, Startup RSS & Build-Time Init Knowledge Pack

Cloud-native Java engineering for Quarkus build-time optimization, GraalVM native-image reflection registration, container memory limits, and blocking-thread guards.

## Included Skills
- `quarkus-graalvm-reflection-and-native-tests` - @RegisterForReflection, Native Integration Tests & Resource Inclusion
- `quarkus-reactive-vs-blocking-event-loop` - Vert.x Event-Loop Safety, @Blocking/@RunOnVirtualThread & Reactive Pool Discipline
- `quarkus-native-vs-jvm-memory-and-gc` - Choosing Native vs Fast-JAR JVM, -Xmx Native RSS Caps & Build RAM Limits

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: aea391d12f5a3d7f9232411fb49b5fd48017ddfb61e8bbd63abc1c680a878f6b`)
- Verified `stateRoot`: `sha256-1c4a6c704fa5d2e0bfa706a4fa162c603c7a29dec0a20791cafbdba5e8c107b1`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/quarkus-graalvm-native-image-pack/build.mjs
node examples/quarkus-graalvm-native-image-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
