# Replay Protection, XML Encryption, and `RelayState` Safety

Even a time-bounded valid assertion can be replayed within its 5-minute validity window unless tracked server-side.

## Replay cache and session binding

- Record every consumed `Assertion/@ID` (scoped by `Issuer`) in a shared cache (Redis/DB) until its `NotOnOrAfter` timestamp expires, and reject any second presentation of the same `Assertion/@ID`.
- Rotate the application session identifier immediately upon SAML login (preventing session fixation) and keep `SessionIndex` if Single Logout (SLO) is supported.

## Encryption and `RelayState` hygiene

- Never treat `<saml:EncryptedAssertion>` as proof of authenticity — encryption provides confidentiality only (anyone holding your public SP cert can encrypt a forged assertion); the inner `<saml:Assertion>` or outer `<samlp:Response>` MUST still carry a valid IdP signature!
- Validate `RelayState` strictly against a same-origin relative path or explicit redirect allowlist before issuing the post-ACS HTTP `302` redirect so SAML ACS cannot be abused as an open redirector.
