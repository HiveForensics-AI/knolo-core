---
name: quarkus-native-vs-jvm-memory-and-gc
description: Choose intentionally between GraalVM native images and Quarkus fast-jar JVM builds based on scale-to-zero latency vs peak JIT throughput.
---
# Native vs JVM Tradeoffs & Memory Limits

## Runtime Sizing
- Choose **GraalVM native** for scale-to-zero serverless, CLI tools, and low-RAM microservices (10–50ms startup, ~30–80 MB RSS), and prefer **Quarkus fast-jar on OpenJDK** for sustained high-throughput CPU workloads where C2 JIT + ZGC/G1GC outperform static native compilation.
- Set explicit container memory caps (`quarkus.native.additional-build-args` / runtime `-Xmx`) and remember native-image builds need 4–8 GB build-runner RAM (`quarkus.native.native-image-xmx`).
- Use distroless/UBI-micro base images (`quay.io/quarkus/quarkus-micro-image`) for minimal CVE footprint.
