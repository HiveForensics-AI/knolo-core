# Squid Forward & Egress HTTP Proxy, Domain Allowlist ACLs, Cache-Dir Tuning, ICAP & Structured Audit Logging Pack

Original Apache-2.0 engineering runbook covering Squid zero-trust outbound domain allowlists, safe CONNECT port restrictions, aufs/rock cache sizing, and access-log telemetry.

## Included Skills
- `zero-trust-egress-allowlists-and-connect-ports` - Zero-Trust Egress Domain Allowlists & Safe CONNECT Rules
- `peek-and-splice-sni-filtering-without-mitm` - Non-Intrusive SNI Peek-and-Splice vs Full TLS Interception
- `file-descriptors-cache-sizing-and-json-logs` - File Descriptor Sizing, Cache Hygiene & SIEM Access Logs

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 2731b600d7fc29ddf37b9189a2cdbb75a2a6a34b1cc30671547bf5e6014008e8`)
- Verified `stateRoot`: `sha256-be5e409602892b2efa9642ea4176630bcac769800cebe9dacf86d23155349a20`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/squid-proxy-egress-acl-ssl-bump-caching-pack/build.mjs
node examples/squid-proxy-egress-acl-ssl-bump-caching-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
