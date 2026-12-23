# SNI, ALPN, Certificate Chains, and mTLS Diagnostics

Because TLS 1.3 encrypts `EncryptedExtensions`, `Certificate`, and `CertificateVerify` right after `ServerHello`, Wireshark cannot show cert details without key logging (`SSLKEYLOGFILE`) — reading the exact TLS alert code narrows the failure immediately.

## High-signal TLS alert decoding

- `unrecognized_name (112)`: client omitted SNI (for example connecting by raw IP) or sent an SNI hostname unmatched by any virtual host.
- `no_application_protocol (120)`: client and server share zero overlapping ALPN protocols (for example gRPC client offering strictly `h2` against a reverse proxy configured only for `http/1.1`).
- `unknown_ca (48)` / `bad_certificate (42)`: either the server omitted an intermediate CA certificate in its chain (test with `openssl s_client -connect host:443 -servername host -showcerts`), the client trust store lacks the private root CA, the leaf cert lacks a matching `SAN` (`CN` alone is ignored by modern clients!), or the server requires mTLS (`certificate_required (116)` when the client omits a client cert).
