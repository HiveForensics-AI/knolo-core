# X.509 and TLS verification mistakes

This note collects the practical errors that make certificate checking useless, drawn
from RFC 6125 (hostname verification), RFC 5280, and CA/Browser Forum rules.

## Hostname verification

- Check the SAN, not the CN. A certificate with `CN=bank.com` and
  `SAN=attacker.com` is for attacker.com.
- Wildcards match exactly one leftmost label: `*.example.com` matches
  `a.example.com` but not `a.b.example.com` or `example.com`.
- Reject embedded NUL bytes and trailing dots in the presented name.
- IP addresses must appear in an IP SAN, not a DNS SAN.
- The reference identity is normalized (lowercase, IDNA) on both sides.

## Expiry and time

- Check both `notBefore` and `notAfter` against a trusted clock.
- A certificate that is valid for one second is still valid; do not add a tolerance
  without a reason.
- UTCTime vs GeneralizedTime parsing bugs are common with years >= 2050.

## Revocation

- Soft-fail (ignore OCSP/CRL errors) turns revocation off during an attack on the responder.
- OCSP stapling moves the check to the server, but the client must still verify the staple.
- CRL sets can be huge; check freshness (`nextUpdate`).

## Trust store mistakes

- Adding a private CA for one service to the global store.
- Disabling verification (`rejectUnauthorized: false`, `verify=False`, `-k`) in production.
- Trusting a certificate because it is self-signed, without pinning it.
- Trusting an issuer by substring of its name.

## Chain building

- The chain must be built to a configured anchor, and the leaf must not be allowed to
  act as its own anchor.
- Cross-signed roots create several valid paths; a validator that stops at the first
  path may pick the wrong one.
- Basic constraints for old v1 certificates: RFC 5280 allows a v1 self-signed anchor,
  but a v1 intermediate should not be treated as a CA.

## Pinning

Certificate or key pinning breaks agility: pins must have backups, and a pin on a
short-lived leaf certificate expires quickly. Prefer pinning a CA or a public key with
a rotation plan.

## Mutual TLS

Client certificates need their own validation: purpose `clientAuth`, an issuer you
trust, and name constraints. "Has a certificate" is not authentication.
