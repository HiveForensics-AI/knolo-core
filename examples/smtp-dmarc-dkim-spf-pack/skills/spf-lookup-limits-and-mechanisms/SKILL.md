# SPF (`v=spf1`) Lookup Ceilings and Evaluation Pitfalls

SPF validates that the sending SMTP client's IP address is authorized by the domain in the SMTP envelope `MAIL FROM` (`Return-Path`), NOT the visible `Header From` shown to users!

## The 10-DNS-lookup `PermError` cliff (RFC 7208 Section 4.6.4)

- Every `include:`, `a`, `mx`, `ptr`, `exists:`, and `redirect=` mechanism counts toward a strict ceiling of **10 DNS lookups** (including nested recursive `include:` trees!). Exceeding 10 lookups returns `PermError` — which fails SPF authentication immediately!
- Also respect the **2 void-lookup** limit (DNS queries returning `NXDOMAIN` or zero records) and NEVER use the deprecated `ptr` mechanism or `+all`.
- Publish AT MOST ONE `v=spf1` TXT record per domain name: having two `v=spf1` TXT records causes immediate `PermError` across all receivers!
- For parked or non-sending domains, explicitly publish `v=spf1 -all` alongside `v=DMARC1; p=reject;` so attackers cannot spoof unused corporate domains.
