# EDNS0 Buffer Sizing, Fragmentation, and TCP/53 Fallback

DNSSEC adds `DNSKEY` and `RRSIG` payloads that push DNS responses over classic 512-byte UDP limits. Broken firewalls blocking IP fragments or TCP port 53 cause intermittent, baffling DNSSEC timeouts.

## Transport hygiene for authoritative and recursive servers

- Set EDNS0 UDP payload size to **1232 bytes** (DNS Flag Day 2020 consensus: fits safely inside IPv6 minimum MTU 1280 without IP-layer fragmentation!).
- Ensure EVERY authoritative nameserver and recursive resolver allows **BOTH UDP/53 AND TCP/53** through every firewall and load balancer: whenever a signed response exceeds 1232 bytes, the server sets the `TC=1` (Truncated) bit and the client MUST retry cleanly over TCP/53!
- Check for broken middleboxes/NAT ALGs that mangle EDNS0 `DO` (DNSSEC OK) flags or drop `TCP/53` SYN packets by testing `dig +tcp +dnssec @<ns> example.com DNSKEY` directly against every published NS IP.
