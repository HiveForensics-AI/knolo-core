# DKIM verification domains, multi-signature, and mail-flow pitfalls

## DKIM signature domain and verification result (RFC 6376 sections 3.5 and 6.1)

- A DKIM signature carries a `d=` tag (signing domain) and `i=` tag
  (AUID/user, optional; if present, the `i=` domain must be the same as or
  a subdomain of `d=` — RFC 6376 section 3.5 / 3.10 check that `i=` is
  within `d=` hierarchy). DMARC alignment uses the `d=` domain of the
  signature, NOT `s=` selector domain and NOT `i=` local user part.
- Only signatures whose cryptographic signature AND body hash verify
  cleanly produce result `pass`. A signature with `d=` matching `From` but
  body modified in transit (`bh` hash mismatch) or bad signature has result
  `fail` and contributes ZERO toward DKIM pass or DKIM alignment.
- DKIM does not authenticate the envelope sender and does not by itself
  protect the SMTP transport connection.

## Multiple DKIM signatures (RFC 6376 section 6.1 / 7.2 and RFC 7489)

- Messages MAY carry multiple `DKIM-Signature` header fields (e.g., one by
  the origin domain and one by a mailing list or ESP). Verify each
  signature independently.
- For DMARC DKIM evaluation, collect the `d=` domains of **all** `pass`
  signatures and test each for alignment against Header From under
  `adkim`. One passing aligned signature satisfies DMARC's DKIM leg even
  if other signatures fail or are unaligned. Never reject DMARC solely
  because _one of_ two signatures failed.

## Forwarding, mailing lists, and ESP misdiagnosis patterns

- **ESP bounce-domain pattern:** A brand (`example.com`) sends via an ESP
  that sets envelope `MAIL FROM` to `bounce.espsender.net`. SPF passes
  for `bounces.espsender.net` (`spf=pass`), which is **unaligned** under
  both relaxed and strict alignment with `example.com` unless sharing
  organizational domain. DKIM signature `d=example.com` with result `pass`
  aligns with `From: @example.com`, so **DMARC passes** via aligned DKIM
  despite unaligned SPF. Misdiagnosing this as "DMARC fails because SPF
  domain differs from From" breaks legitimate newsletter delivery.
- **Simple forwarding:** Plain SMTP forwarding (no header/body rewrite)
  keeps DKIM intact (`dkim=pass` at final receiver if forwarding does not
  alter signed headers), but changes envelope sender (SRS rewrite) or
  breaks original sender IP for SPF (`spf=fail`/`softfail` at original
  domain). An aligned DKIM signature still passes DMARC.
- **Mailing lists:** Mailing lists commonly prepend `[list]` to `Subject`
  or rewrite footers/body (breaking `bh` body hash -> `dkim=fail`) and
  replace envelope sender (`spf` for list domain). Without a fresh DKIM
  signature by the list or DMARC mitigation, DMARC for the original
  `From` fails. Archiver / list `munge` behavior must not be claimed to
  preserve original DKIM when body changed.
- **Relaxed vs. strict trap:** `mail.sub.example.com` vs `example.com`
  align under relaxed (`r`) when sharing org domain `example.com`, but do
  NOT align under strict (`s`) `aspf=s` / `adkim=s`.
