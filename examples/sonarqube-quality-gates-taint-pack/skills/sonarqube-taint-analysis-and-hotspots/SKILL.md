---
name: sonarqube-taint-analysis-and-hotspots
description: Catch SQLi, XSS, SSRF, and path traversal in SonarQube by reviewing Security Hotspots deliberately and registering internal sanitizers.
---
# Taint Analysis & Security Hotspot Workflow

## AppSec Integration
- Treat SonarQube cross-file taint findings (SQL injection, command injection, SSRF, path traversal) as release-blocking P0 defects and fix them at the dataflow sink (parameterized queries, allowlists) rather than silencing the warning.
- Establish a lightweight Security Hotspot review SLA: mark hotspots `Safe` only with an audit comment explaining the concrete guard (e.g. `regex allowlist enforced in validatePath()`).
- Configure custom sanitizer/source definitions when teams use internal validation wrappers to keep taint false positives low.
