---
name: reproducible-builds-and-wrapper-pins
description: Produce byte-identical JARs and prevent developer JDK/Maven version drift.
---
# Reproducible Output Timestamps & Maven Wrapper

## Operational Guidance
- Set project.build.outputTimestamp in pom.xml and commit the Maven Wrapper (mvnw + .mvn/wrapper/maven-wrapper.properties with distributionSha256Sum).
- Configure maven-toolchains-plugin and maven-compiler-plugin <release> so bytecode targets match production JDKs regardless of the host runner.
