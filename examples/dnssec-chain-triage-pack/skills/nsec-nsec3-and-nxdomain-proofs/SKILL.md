# Authenticated Denial of Existence (`NSEC` vs `NSEC3`)

DNSSEC must cryptographically prove when a domain or record type does NOT exist (`NXDOMAIN` / `NODATA`). Misconfigured `NSEC3` parameters trigger CPU DoS or validator rejections (`INSECURE` / `BOGUS`).

## RFC 9276 `NSEC3` best practices

- Set `NSEC3` additional iterations strictly to **`0`** (1 SHA-1 hash total) and use an empty salt (`-`): high iteration counts (> 50–100) give virtually zero privacy benefit against offline GPU zone-walking while enabling algorithmic complexity DoS against recursive resolvers! Modern BIND/Unbound treat high iteration counts (> 50/100) as insecure or SERVFAIL.
- Avoid `NSEC3 Opt-Out` on ordinary enterprise zones (Opt-Out exists strictly for massive registry TLDs with millions of unsigned delegations, because it permits unsigned delegations to lack proof of non-existence).
- Verify wildcard records and empty non-terminals (ENTs) resolve cleanly with `delv` on both existing (`A`/`AAAA`) and missing (`TXT`/`CAA`) RRtypes!
