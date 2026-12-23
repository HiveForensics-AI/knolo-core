# Tracing DNSSEC Chain-of-Trust and `SERVFAIL` Outages

When a recursive validating resolver (Unbound, BIND, Cloudflare `1.1.1.1`, Google `8.8.8.8`) encounters a broken DNSSEC chain, it returns `SERVFAIL` with zero answers — making a DNSSEC signing mistake indistinguishable from a total domain outage unless you query with `+cd` (Checking Disabled).

## Rapid 3-step `SERVFAIL` isolation

1. Query `dig @1.1.1.1 example.com A` vs `dig @1.1.1.1 +cd example.com A`: if `+cd` returns the exact expected `NOERROR` IP while normal lookup returns `SERVFAIL` (often with RFC 8914 Extended DNS Error `EDE` code 6 `DNSSEC Bogus`, 7 `Signature Expired`, or 9 `DNSKEY Missing`), the failure is 100% DNSSEC validation!
2. Run `delv +rtrace +multiline example.com A` (or `dig +trace +dnssec`) to pinpoint the exact broken link:
   - Missing or mismatched `DS` key tag / digest at the parent TLD zone vs child zone's `DNSKEY` (SEP bit `257`).
   - Expired `RRSIG` (`inception` in the future or `expiration` in the past due to stalled zone re-signing or bad authoritative clock).
   - Missing `RRSIG` on an unsigned apex or delegated subzone lacking a matching `DS` removal!
