# TLS 1.3 `KeyShare`, `HelloRetryRequest`, and Cipher Negotiation

Unlike TLS 1.2, TLS 1.3 sends an optimistic ephemeral key share in the initial `ClientHello`. Group or signature mismatches cause either an extra round trip (`HelloRetryRequest`) or immediate `handshake_failure` alerts.

## Diagnosing group and signature alerts

- `handshake_failure (40)` or `insufficient_security (71)` immediately after `ClientHello`: compare `supported_groups` (`x25519`, `secp256r1`, `X25519MLKEM768`) and `signature_algorithms` (`ecdsa_secp256r1_sha256`, `rsa_pss_rsae_sha256`) between client and server. Note that legacy `rsa_pkcs1_sha256` is FORBIDDEN for TLS 1.3 certificate signatures (PSS is mandatory for RSA keys in TLS 1.3!).
- When the client's `key_share` group is not preferred by the server (for example client offers `x25519` while a FIPS server accepts only `secp256r1`), the server responds with a `HelloRetryRequest` (encoded as a `ServerHello` with the special SHA-256("HelloRetryRequest") random sentinel `cf21ad74...`). Broken legacy proxies or packet filters sometimes mishandle `HelloRetryRequest` and drop the connection.
- For post-quantum hybrid key shares (`X25519MLKEM768`), the `ClientHello` grows past a single 1,500-byte TCP segment; buggy firewalls or DPI boxes that assume `ClientHello` fits in one packet stall or reset the flow — capture PCAPs and check for fragmented `ClientHello` TCP retransmissions!
