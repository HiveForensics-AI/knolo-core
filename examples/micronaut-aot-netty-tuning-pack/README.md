# Micronaut Ahead-of-Time (AOT) Compilation, Netty Event-Loop Isolation & Bean Validation Knowledge Pack

JVM microservice standards for Micronaut compile-time DI, @ExecuteOn blocking offload, AOT optimizations, and HTTP client/server connection bounds.

## Included Skills
- `micronaut-netty-event-loop-and-executeon` - Protecting Netty Event Loops with @ExecuteOn(TaskExecutors.BLOCKING) & Non-Blocking HTTP
- `micronaut-aot-and-compile-time-di` - Compile-Time DI Verification, Micronaut AOT Optimizations & Introspected DTOs
- `micronaut-http-client-timeouts-and-validation` - Explicit HttpClient Timeouts, Max Request Size Caps & Bean Validation Hygiene

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 48924e78685b0db365c842349c2d3b8d008882bb07305942bef833ede61e60d9`)
- Verified `stateRoot`: `sha256-8ad3304bcdc12eb0d46570803c037d6df8925926bbb10940d82c67dbd1bb579b`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/micronaut-aot-netty-tuning-pack/build.mjs
node examples/micronaut-aot-netty-tuning-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
