# Atomic `nftables` Rulesets and Stateful Rule Ordering

Legacy `iptables` shell scripts mutate rules one command at a time — leaving transient unguarded windows or locking administrators out mid-reload on a syntax error. `nftables` commits an entire file atomically via netlink transactions!

## Clean `nftables` architecture

- Use the dual-stack `table inet filter` family so IPv4 and IPv6 firewall policy stays synchronized in ONE ruleset rather than drifting between separate `iptables` and `ip6tables` files!
- Put `flush ruleset` at the top of `/etc/nftables.conf`, validate syntax BEFORE applying (`nft -c -f /etc/nftables.conf`), and load atomically (`nft -f /etc/nftables.conf`) so either the entire new ruleset takes effect in one kernel commit or the old ruleset remains 100% untouched.
- Standardize base `input`/`forward` chain fast-path ordering with `policy drop;`:
  1. `ct state established,related accept` (fast-paths 99% of traffic in one check).
  2. `ct state invalid drop` (drops malformed/out-of-window/asymmetric packets BEFORE stateless allow rules).
  3. `iifname "lo" accept` and required ICMP/ICMPv6 (`nd-neighbor-solicit`, `nd-neighbor-advert`, `nd-router-advert`, `packet-too-big` — NEVER block all ICMPv6 or IPv6 Neighbor Discovery and PMTUD break completely!).
  4. Explicit named sets (`@allowed_admin_v4`, `@service_ports`) for O(1) hash/interval matching.
