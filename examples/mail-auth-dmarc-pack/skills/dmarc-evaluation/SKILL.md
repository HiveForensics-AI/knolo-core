# DMARC evaluation, policy selection, and disposition

## Pass / fail evaluation rule (RFC 7489 section 6.6.1 and section 3)

- Compute the domain list that passes SPF authentication and the domain
  list that passes DKIM signature verification. For each candidate domain,
  check alignment against the Header From domain under the active policy's
  `aspf` (for SPF) and `adkim` (for DKIM) settings.
- DMARC **passes** if and only if BOTH of these hold:
  1. The message has a single Header From domain (or qualifies under single
     domain extraction); AND
  2. At least ONE of the following is true:
     - a `pass` SPF result has an SPF domain aligned with Header From under
       `aspf`; OR
     - a `pass` DKIM result has a signature `d=` domain aligned with Header
       From under `adkim`.
- Otherwise DMARC **fails** (assuming DMARC policy lookup produced a policy;
  when no DMARC record is found at the domain or its organizational domain,
  there is no DMARC policy, which is distinct from `p=none`).
- Consequence: an unaligned SPF pass (for example, an ESP bounce domain)
  does NOT rescue a failing DKIM signature for DMARC, and a failing SPF
  result does NOT break DMARC when an aligned DKIM signature passes. Only
  ONE aligned pass is required; partial failure of other mechanisms is
  normal by design.

## Record discovery order and multi-record rules (RFC 7489 section 6.6.3)

- DMARC policy lookup queries TXT records at `_dmarc.<from-domain>`.
- If no DMARC record exists at `_dmarc.<from-domain>` and the domain is a
  subdomain of an organizational domain (not itself an organizational
  domain), look up `_dmarc.<organizational-domain>` as the Organizational
  Domain fallback. At the Organizational Domain lookup, if no `sp` tag is
  present, the organizational record's `p` applies to the subdomain.
- Multiple DMARC records found at a lookup point mean undefined policy
  handling (RFC 7489 section 6.6.1 / 6.6.3: at most one record should exist;
  operators SHOULD treat multiple DMARC records as no valid DMARC policy or
  apply documented local policy — never invent a `p=reject` outcome from
  conflicting multiple records). Return an explicit record-error state.
- A record at `_dmarc` must start with `v=DMARC1` (case-sensitive tag
  convention per RFC 7489 grammar) and contain `p=`; ignore unrelated TXT
  records at the same name if they do not begin with `v=DMARC1`.

## Policy tags and subdomain precedence (RFC 7489 section 6.3)

- `p` (`none`, `quarantine`, `reject`) is the requested policy for the
  domain itself. `sp` is the requested policy for subdomains; when `sp` is
  absent on an Organizational Domain policy covering a subdomain, fall back
  to `p` from that organizational record. When `p` is looked up on the exact
  domain and the queried domain IS a subdomain of an org domain whose record
  you are applying as `p` fallback, apply `p` to the message.
- `adkim` and `aspf` default to relaxed (`r`) when omitted.
- `pct` defaults to `100` when omitted. Valid `pct` is an integer from 0 to
  100; RFC 7489 defines out-of-range values conservatively (treat invalid
  tag values with documented fail-safe/default behavior and never treat
  `pct=0` as an instruction to apply `reject` to 100% of messages — `pct=0`
  applies the requested policy to zero percent of failing messages, which
  is still `p=none`-like delivery for failing mail, never escalates policy).
- `pct` applies ONLY to messages that FAIL DMARC. Messages that PASS DMARC
  are never subject to `quarantine` or `reject` under a `p` policy because
  of DMARC.

## Deterministic `pct` modeling

- `pct` sampling is a probabilistic fraction of failing messages, not a
  deterministic per-message rule. For reproducible testing, model sampling
  with an explicit deterministic integer `roll` in `[0, 99]` (representing
  the message's sample bucket) and apply policy iff `roll < pct` (so at
  `pct=50`, `roll=49` applies policy and `roll=50` does not). Always label
  that outcome as model-based bucket evaluation, not live probabilistic
  sampling.
