# Squid Egress Domain Allowlisting, SSL-Bump Peek/Splice & Proxy Loop Guards Knowledge Pack

Enterprise egress proxy hardening for Squid ACL allowlists, TLS SNI peek-and-splice inspection, SSRF private-IP blocking, and file-descriptor scaling.

## Included Skills
- `squid-egress-allowlist-and-ssrf-blocks` - Default-Deny Egress ACLs, Safe_ports & Blocking RFC1918/Metadata SSRF
- `squid-ssl-bump-peek-and-splice` - Non-Decrypting SNI Peek/Splice Filtering vs MITM Cert Governance
- `squid-fd-limits-logging-and-ha` - max_filedescriptors Sizing, JSON Access Logs & Proxy Loop Prevention

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: f31746073dd3ce2a269628c94614ae97ec8438b6bce6764842cd0185087ff110`)
- Verified `stateRoot`: `sha256-bd7ee64af151d3b4998ec155495216bff7442b458bf86d622d88f43eae158a61`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/squid-egress-allowlist-ssl-bump-pack/build.mjs
node examples/squid-egress-allowlist-ssl-bump-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
