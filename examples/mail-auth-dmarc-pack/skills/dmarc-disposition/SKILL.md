# Disposition actions, no-record vs. p=none, and aggregate reports

## Disposition semantics (RFC 7489 section 6.3 and section 7)

- `p=none`: monitoring / no-action requested. When DMARC fails under
  `p=none` (or when `pct` does not apply the stronger policy), DMARC itself
  requests NO quarantine and NO reject; delivery decision is left to normal
  local policy. Never translate `p=none` into a `reject` or `quarantine`
  instruction merely because authentication failed.
- `p=quarantine`: treat mail as suspicious; receiver typically places it in
  a spam/quarantine folder (still a local policy decision, but more severe
  than `none`).
- `p=reject`: message should be rejected (e.g., SMTP 5xx refusal at SMTP
  time or discarded according to receiver policy) when selected by policy
  and `pct` bucket. Do not call DMARC `reject` an SMTP 250 acceptance.

## No DMARC record vs. p=none

- "No DMARC record" (NXDOMAIN or only non-`v=DMARC1` TXT at `_dmarc.domain`
  and no org-domain record) means the domain publishes NO DMARC policy and
  DMARC disposition is `none` only by absence of instruction, NOT by an
  operator-published `p=none`. Keep `recordFound: false` distinct from
  `recordFound: true, policy: "none"` in structured outputs and reports.
- A domain with `p=none` IS a DMARC participant publishing monitoring
  policy and typically requests aggregate reports via `rua`; a domain with
  no DMARC record does not publish an `rua` tag.

## Aggregate reporting destination authorization (RFC 7489 section 7.1)

- `rua` lists aggregate report URIs (`mailto:...` and optionally HTTP URIs).
- For a `mailto:` URI whose destination domain differs from the domain on
  which the DMARC record was found, the receiver MUST check external
  destination authorization before sending reports (RFC 7489 section 7.1).
  Construct the DNS TXT query name using `<record-domain>` (the domain on
  which the DMARC record was found — exact subdomain for an exact-domain
  record, organizational domain for an organizational-domain record) as
  `<record-domain>._report._dmarc.<destination-domain>`. Record and expose
  that exact queried DNS name in any authorization output so reviewers can
  reproduce the lookup.
- A TXT record containing `v=DMARC1` at that exact query name authorizes
  external aggregate reporting to that destination (RFC 7489 section 7.1).
  Absence of that record means DO NOT send external aggregate reports to
  that destination.
- Same-domain `rua` destinations (destination domain equals the domain
  being reported for / policy domain) do not need an external
  authorization record. Never send aggregate reports (which can leak
  third-party email metadata) to an unauthorized external destination.

## Receiver policy override boundary

- DMARC disposition is a request to the receiving domain's policy engine,
  not an unconditional SMTP mandate. Local policy can override, but an
  agent writing a DMARC filter MUST apply `p`/`sp`/`pct` faithfully and log
  which policy source (`p`, `sp`, organizational fallback, or no record)
  produced the requested action.
