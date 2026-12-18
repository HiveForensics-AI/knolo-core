# HTTP/2 attack surface and server hardening

HTTP/2 turned several classic attacks into cheap protocol-level attacks. This note is
an original summary of published HTTP/2 vulnerabilities and the mitigations in RFC
9113 section 10 and vendor advisories.

## Rapid Reset (CVE-2023-44487)

A client opens a stream, sends `HEADERS`, and immediately `RST_STREAM`, in a loop. The
server does work for each request while the client pays almost nothing. Mitigation:
count resets per connection, cap concurrent streams, and rate-limit stream churn;
servers added `SETTINGS_MAX_CONCURRENT_STREAMS` enforcement plus reset accounting.

## CONTINUATION flood

One `HEADERS` frame followed by endless `CONTINUATION` frames keeps the connection in
"header block" state, so the server must buffer the block before it can even parse it.
Mitigation: cap the header block size (`SETTINGS_MAX_HEADER_LIST_SIZE`), count
continuation frames, and enforce a timeout.

## HPACK bomb

A tiny compressed header block expands to gigabytes through the dynamic table.
Mitigation: bound the decompressed header list size and the table size.

## Compression and secrets

`DATA` is not compressed in HTTP/2, but HPACK compresses headers, and headers contain
cookies and authorization tokens. Side-channel work (BREACH-style) applies when
attacker input and secrets share a compression context. Do not put secrets in
compressible positions.

## h2c smuggling

A proxy that forwards `Upgrade: h2c` or `Connection`-hop headers can let a client
speak HTTP/2 to an origin that expected HTTP/1.1. Strip `Upgrade` and hop-by-hop
headers at the edge, and do not enable h2c on the backend.

## Request smuggling

`content-length` vs `DATA` length mismatch, and ambiguous transfers between HTTP/1.1
and HTTP/2 front ends, enable desync. Normalize framing at the edge and reject
messages where the declared length disagrees with the body.

## Operational checklist

- Enforce `SETTINGS_MAX_CONCURRENT_STREAMS`, `MAX_FRAME_SIZE` (16384 default,
  max 2^24-1), and `MAX_HEADER_LIST_SIZE`.
- Time out idle connections and half-closed streams.
- Send `GOAWAY` with the last processed stream id for graceful drain.
- Log `RST_STREAM` rates per client.
- Terminate TLS with ALPN `h2`; don't rely on h2c upgrade.
