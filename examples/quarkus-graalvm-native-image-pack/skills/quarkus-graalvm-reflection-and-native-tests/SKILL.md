---
name: quarkus-graalvm-reflection-and-native-tests
description: Prevent ClassNotFoundException and blank JSON in Quarkus GraalVM native binaries by registering reflection targets and running @QuarkusIntegrationTest in CI.
---
# Quarkus GraalVM Native Image Correctness

## Native Compilation Rules
- Annotate non-endpoint DTOs, dynamic serializers, and third-party classes accessed reflectively with `@RegisterForReflection` (or explicit `reflect-config.json`) in `quarkus` so GraalVM dead-code elimination does not strip constructors or fields.
- Include static templates, SQL files, and certificates explicitly via `quarkus.native.resources.includes` because native images do not embed arbitrary classpath files automatically.
- Always run `@QuarkusIntegrationTest` against the compiled native binary in CI (not just JVM `@QuarkusTest`) to catch reflection, TLS truststore, and charset omissions before production.
