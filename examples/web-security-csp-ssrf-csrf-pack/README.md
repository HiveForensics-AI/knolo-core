# Web Application CSP Nonces, SSRF Egress Filtering & Session Hardening Knowledge Pack

Apache-2.0 AppSec pack for strict nonce-based Content-Security-Policy, DNS-rebinding-safe SSRF egress guards, SameSite/HttpOnly session cookies, and CORS safety.

## Included Skills
- `websec-ssrf-dns-rebinding` - SSRF SsrfDnsRebindingGuard, IP-Pinning & Cloud Metadata Blocking
- `websec-csp-nonce-trusted-types` - Strict Nonce-Based CSP, Trusted Types & DOM XSS Elimination
- `websec-cookies-cors-csrf` - Hardened Session Cookies (__Host-), Strict CORS & CSRF Protection

## Verification Artifacts
- Pinned V5 Knowledge Image: `verification/skills.v5` (`sha256: 8e5347c2f894add015adf4fa496e2f5ec5816513e62feb1aaf60cc8f4962f355`)
- Verified `stateRoot`: `sha256-94219f0ed949d31db5359ebeaadef78d2635642217addaddc5610c5af6248d71`
- Redacted receipt bundle, replay verification, citation, and tamper-rejection proof under `verification/`.

## Reproducible Commands
```bash
node examples/web-security-csp-ssrf-csrf-pack/build.mjs
node examples/web-security-csp-ssrf-csrf-pack/verify.mjs
```

## License
Apache-2.0 (see `LICENSE`).
