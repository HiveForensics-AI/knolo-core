# RPKI ROA Authoring and `maxLength` Hygiene

Route Origin Authorizations (ROAs) cryptographically bind an IP prefix to an authorized origin Autonomous System Number (ASN). Misconfigured `maxLength` values either drop legitimate traffic or weaken hijack protection.

## Exact-length ROAs prevent forged-origin sub-prefix hijacks

- Set `maxLength` equal to the exact prefix length you actually announce in BGP whenever possible (for example `198.51.100.0/24` with `maxLength: 24`, NOT `/22` with `maxLength: 24` unless you actively announce all `/24`s).
- A loose `maxLength` permits an attacker to forge your ASN in the `AS_PATH` and announce a more-specific sub-prefix that passes RPKI Route Origin Validation (`Valid`) while hijacking traffic globally.
- If you announce both an aggregate (`/22`) and specific sub-prefixes (`/24`), publish individual exact-length ROAs for each announced prefix rather than one wide `maxLength`.

## Multi-origin and DDoS scrubbing transitions

- Before adding a new upstream, anycast DDoS scrubber, or traffic-engineering origin ASN, publish the secondary ROA AND wait at least 30–60 minutes for global Relying Party caches (Routinator, rpki-client, OctoRPKI) to sync before originating the BGP announcement.
- Use `AS0` ROAs strictly on unallocated or permanently unrouted address blocks to mark any announcement of those blocks as `Invalid`; never publish an `AS0` ROA overlapping an active prefix.
