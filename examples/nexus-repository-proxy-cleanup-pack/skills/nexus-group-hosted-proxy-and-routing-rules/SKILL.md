---
name: nexus-group-hosted-proxy-and-routing-rules
description: Prevent dependency confusion in Sonatype Nexus Repository by placing Hosted repos first in Group repos and attaching BLOCK Routing Rules on Proxy repos.
---
# Sonatype Nexus Repository Layering & Routing Rules

## Supply-Chain Defense
- Always expose packages through **Group** repositories in `sonatype` Nexus ordering internal **Hosted** repositories strictly ahead of external **Proxy** repositories (`npm-group` = `[npm-hosted, npm-proxy]`).
- Attach explicit **Routing Rules** (`mode: BLOCK`, regex `^/@mycorp/.*` or `^/com/mycorp/.*`) to every external Proxy repository so Nexus never leaks internal package names upstream or pulls squatted public packages.
- Set `Deployment Policy: Disable redeploy` on `*-releases` Hosted repositories so released artifact versions remain strictly immutable.
