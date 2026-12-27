---
name: micronaut-aot-and-compile-time-di
description: Keep Micronaut startup fast and GraalVM-ready by using @Serdeable/@Introspected compile-time serialization, AOT plugins, and zero runtime reflection.
---
# Compile-Time DI & Micronaut AOT

## Build-Time Performance
- Adopt `micronaut-serde` (`@Serdeable`) and `@Introspected` on all HTTP/Kafka DTOs instead of reflection-based Jackson databinding, eliminating runtime reflection overhead and simplifying GraalVM native-image builds.
- Enable the Micronaut AOT Gradle/Maven plugin (`optimizeServiceLoading`, `precomputeEnvironmentProperties`, `deduceEnvironment`) so environment detection and YAML parsing happen once at build time.
- Keep annotation processors (`micronaut-inject-java`, `micronaut-validation-processor`, `micronaut-data-processor`) strictly version-aligned with the Micronaut BOM.
