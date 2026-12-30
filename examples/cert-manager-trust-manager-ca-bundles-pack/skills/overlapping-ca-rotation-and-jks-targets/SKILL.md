---
name: overlapping-ca-rotation-and-jks-targets
description: Perform zero-downtime internal CA rotations by listing old + new CAs in Bundle sources and emitting JKS/PKCS12.
---
# Zero-Downtime Overlapping CA Rotation & JVM JKS/PKCS12 Targets

## Operational Guidance
- During internal root CA rotation, add the new CA certificate alongside the existing CA inside the trust-manager Bundle sources first, wait until all workloads reload the expanded truststore, issue new leaf certs, and remove the retiring CA only after all old leaves expire.
- Use trust-manager target.additionalFormats (jks / pkcs12) for Java/JVM microservices so teams stop maintaining fragile initContainer keytool scripts.
