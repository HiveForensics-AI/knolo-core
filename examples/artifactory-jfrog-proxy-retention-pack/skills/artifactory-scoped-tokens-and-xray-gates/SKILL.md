---
name: artifactory-scoped-tokens-and-xray-gates
description: Secure CI artifact publishing in JFrog Artifactory with OIDC short-lived tokens, published BuildInfo metadata, and release-promotion CVE gates.
---
# Identity, Provenance & Promotion Gates

## Security Operations
- Replace static Artifactory API keys (deprecated) with short-lived **OIDC-exchanged Access Tokens** scoped strictly to the target repository and `read`/`write` permissions.
- Publish `BuildInfo` (`jf rt bp`) linking every artifact SHA-256 to its Git commit SHA, CI job URL, and dependency tree for instant vulnerability blast-radius queries.
- Gate staging-to-production repository promotions on automated malware/CVE policy scans (Xray or Trivy/Grype).
