---
name: lambda-snapstart-uniqueness-and-crac-hooks
description: Prevent stale connections and duplicated PRNG/credentials in AWS Lambda SnapStart using CRaC lifecycle hooks and primed initialization.
---
# AWS Lambda SnapStart & CRaC Lifecycle Safety

## Snapshot Hygiene
- When enabling `snapstart` (Java/Python/.NET) on AWS Lambda, close open database/TLS sockets in `beforeCheckpoint` and re-establish fresh sessions or short-lived STS tokens in `afterRestore` so restored microVMs never inherit expired credentials or broken TCP handles.
- Never generate static nonces, UUIDs, or cache timestamps once at class-load time if uniqueness is required across invocations; use OS/CSPRNG randomness after restore.
- Always invoke published **versioned aliases** (`my-fn:prod`) rather than `$LATEST`, because SnapStart only activates on published versions.
