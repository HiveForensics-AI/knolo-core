# Identity extraction and domain alignment for DMARC

## Scope and governing standards

These notes summarize normative rules for evaluating Domain-based Message
Authentication, Reporting, and Conformance (DMARC, RFC 7489) against Sender
Policy Framework (SPF, RFC 7208) and DomainKeys Identified Mail (DKIM, RFC 6376).
They are normative summaries with section citations; they do not replace the
RFCs and do not prove that a specific DNS answer or signature verification was
performed correctly. Never treat alignment alone as authentication: alignment
is only computed over identities that have already _passed_ authentication.

## Header From domain extraction (RFC 7489 section 3.1.1 and section 4.1)

- DMARC operates on the domain name in the RFC 5322 `From` header field (the
  visible author domain), NOT on `Return-Path` (SMTP `MAIL FROM` envelope
  domain) and NOT on `Reply-To`.
- Extract the domain from the single RFC 5322 `From` header field. Domain
  comparison is case-insensitive (canonicalize to lowercase ASCII / A-label).
- Multiple `From` header fields, or a single `From` field containing multiple
  distinct domain names, put DMARC outside its defined single-domain model
  (RFC 7489 section 4.1 says DMARC is designed to operate only on messages
  with a single `From` header with a single domain). Treat multi-domain or
  duplicate-`From` input as NOT eligible for a DMARC pass decision; never
  silently pick the first domain and report DMARC pass.
- Remove any trailing root dot on DNS names when comparing (`example.com.`
  equals `example.com`), but never strip interior labels or collapse
  registrable boundaries.

## Organizational domain vs. exact domain (RFC 7489 section 3.2)

- The organizational domain of a DNS name is determined relative to a public
  suffix list (PSL), typically one label above the effective public suffix
  (for example, organizational domain of `mail.example.co.uk` is
  `example.co.uk` because `co.uk` is a public suffix).
- Never compute organizational domain by naive last-two-label splitting:
  last-two-labels of `mail.example.co.uk` would be `co.uk`, which is a public
  suffix, causing unrelated organizations under `.co.uk` to appear aligned.
  Always resolve against a supplied public-suffix table / resolver function.

## Relaxed vs. strict alignment modes (RFC 7489 section 3.1.2)

- SPF alignment mode is `aspf` (`r` = relaxed, the default when `aspf` is
  absent; `s` = strict when `aspf=s`). DKIM alignment mode is `adkim`
  (`r` default, `s` strict).
- Strict SPF alignment: the authenticated SPF domain (SPF scope domain that
  produced `spf=pass`) must equal the Header From domain after lowercasing.
- Relaxed SPF alignment: the authenticated SPF domain and Header From domain
  must have the SAME organizational domain (both exact match and subdomain
  match under the same organizational domain align; a public suffix itself
  is not an organizational domain).
- Strict DKIM alignment: the `d=` domain of a DKIM signature that returned
  `pass` must equal the Header From domain.
- Relaxed DKIM alignment: the `d=` domain of a `pass` DKIM signature and the
  Header From domain must share the same organizational domain.
- Only `pass` results qualify: an aligned `spf=softfail`, `spf=neutral`,
  `spf=fail`, `spf=permerror`, or `spf=none` result NEVER creates SPF
  alignment, and a DKIM signature whose cryptographic verification fails
  (`dkim=fail`, `none`, `temperror`, `permerror`) NEVER creates DKIM
  alignment regardless of how well its `d=` domain matches `From`.
