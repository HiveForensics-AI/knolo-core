---
name: node-tls-and-ca-bundle-pitfalls
description: Avoid common Node.js TLS configuration mistakes with NODE_EXTRA_CA_CERTS, ca option overrides, and SNI.
---

# Node.js TLS and CA Bundle Pitfalls

## Never Disable Verification

- Never set `rejectUnauthorized: false` or `NODE_TLS_REJECT_UNAUTHORIZED=0` in production or CI. Disabling certificate verification removes both confidentiality and peer authentication against active MITM attacks.

## `ca` Option Replaces Defaults vs `NODE_EXTRA_CA_CERTS`

- Passing `ca: [customCa]` to `https.Agent` or `tls.connect` **replaces** Node.js's built-in Mozilla root store completely. Public HTTPS endpoints will fail with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` unless you either combine with `tls.rootCertificates` or use `NODE_EXTRA_CA_CERTS`.
- `NODE_EXTRA_CA_CERTS=/path/to/corp-ca.pem` **appends** to the default root store, but Node.js reads it **only once at process startup**. Mutating `process.env.NODE_EXTRA_CA_CERTS` after startup has no effect.

## SNI and Hostname Verification

- When connecting to an IP address or a local tunnel forwarding to a virtual host, pass `servername: 'target.example.com'` explicitly so OpenSSL sends the expected SNI extension and validates the certificate SAN against that hostname.
- If implementing a custom `checkServerIdentity(host, cert)` hook (for example, pinning a specific SPIFFE URI SAN), call `tls.checkServerIdentity(host, cert)` first or enforce exact SAN/fingerprint equality; never return `undefined` unconditionally.
- When reloading certificates in a long-lived Node.js `https.Server`, call `server.setSecureContext({ key, cert, ca })` so new connections pick up rotated credentials without dropping in-flight sockets.
