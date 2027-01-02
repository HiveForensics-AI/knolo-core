# SPF record discovery, mechanisms, and lookup limits

## Record discovery and syntax (RFC 7208 sections 3.2, 4.5, and 5.5)

- SPF checks the identity domain: typically SMTP `MAIL FROM` (envelope
  sender, or `postmaster` domain fallback for null sender `<>` during
  bounce checks — check `helo` identity separately when evaluating HELO
  scope, and keep the scope domain in structured output). SPF never checks
  the RFC 5322 `From` header directly for authentication.
- Query TXT records at the domain. Ignore TXT strings not beginning with
  `v=spf1` (exact version prefix). A domain publishing zero `v=spf1` TXT
  records produces SPF result **`none`**. More than one `v=spf1` record at
  the same domain produces **`permerror`** — never concatenate two SPF
  records or pick one at random.

## Qualifiers and mechanism matching (RFC 7208 section 4.6 and section 5)

- Mechanism prefixes (qualifiers): `+` Pass (default when no prefix
  present), `-` Fail, `~` SoftFail, `?` Neutral. When a mechanism matches
  the sender IP, the mechanism's qualifier determines the result:
  `+` -> `pass`, `-` -> `fail`, `~` -> `softfail`, `?` -> `neutral`. Do NOT
  collapse `~` (softfail) into `pass` or treat `?` as `pass`.
- `all` always matches. `-all` yields `fail` for anything reaching it;
  `~all` yields `softfail`; `?all` yields `neutral`; `+all` yields `pass`
  (a dangerous wildcard rule that matches every sender — flag `+all` in
  static config reviews as a policy smell).
- `ip4` matches IPv4 addresses in the given network range; `ip6` matches
  IPv6 ranges. Address family mismatch never matches (IPv6 sender is not
  matched by `ip4`).
- `a` matches A/AAAA addresses of specified domain (or current domain);
  `mx` matches A/AAAA of the domain's MX targets; `exists` matches when
  domain exists (A record query). These mechanisms cause DNS queries.
- `include:<domain>` matches (returns Pass for the current check) **if and
  only if** evaluating SPF for `<domain>` yields `pass`. If the included
  domain yields `fail`, `softfail`, `neutral`, or `none`, `include` does
  NOT match and evaluation continues to the next mechanism (it does not
  propagate the nested non-pass result). If nested evaluation yields
  `temperror` or `permerror`, evaluation stops and returns that error
  (RFC 7208 section 5.2: `include` propagation of errors — `temperror` ->
  `temperror`, `permerror` -> `permerror`). Model nested outcomes
  explicitly by input rather than assuming nested `fail` aborts the
  outer list: nested `fail` or `none` simply does not match `include`.

## DNS-causing terms limit and redirect modifier (RFC 7208 section 11.1 and section 6.1)

- SPF imposes a limit of **10** DNS-causing terms during evaluation: terms
  `include`, `a`, `mx`, `ptr`, `exists` (and modifier `redirect`) each count
  as DNS-causing terms when evaluated/encountered in evaluation; exceeding
  **10** evaluated DNS-causing terms causes **`permerror`** ("Too many DNS
  queries"). Model the counted term list explicitly as an ordered input
  list of evaluated term names (`include`, `a`, `mx`, `ptr`, `exists`,
  `redirect`) and return `permerror` if evaluation requires a term with
  cumulative count > 10. Void lookup maximum is 2 per RFC 7208 section
  11.1 (empty/non-existent domain answers) — track void lookup count
  separately from DNS-causing term count.
- `redirect=<domain>` modifier is evaluated ONLY after all mechanisms in
  the record have been evaluated without a match (it is a modifier, not an
  early-exit mechanism). `redirect` counts toward the DNS term limit and
  the final result is the result of evaluating SPF at `<domain>`.

## Common static config hazards

- More than one `v=spf1` TXT string (often created by appending a second
  record instead of editing the existing one) -> `permerror` for all
  senders, breaking even legitimate senders listed inside either record.
- Chained `include` providers exceeding 10 DNS-causing terms -> `permerror`
  even when every provider individually works. Static analysis of full
  include trees (with DNS-term budget arithmetic) catches this before
  deployment.
