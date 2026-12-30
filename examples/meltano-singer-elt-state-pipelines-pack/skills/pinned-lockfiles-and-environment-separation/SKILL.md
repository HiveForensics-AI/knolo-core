---
name: pinned-lockfiles-and-environment-separation
description: Pin Singer tap/target plugin lockfiles and separate Meltano dev, staging, and prod environments cleanly.
---
# Pinned Singer Plugin Lockfiles & Environment Isolation

## Operational Guidance
- Commit meltano.yml alongside plugins/*.lock files with exact pip_url versions so CI and production containers install identical Singer SDK tap and target releases without silent upstream schema breaks.
- Use Meltano named environments (dev, staging, prod) to override target schemas, batch sizes, and secret env-var references while keeping tap catalog selection rules shared and version-controlled.
