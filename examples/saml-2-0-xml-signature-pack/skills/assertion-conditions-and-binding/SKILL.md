# Mandatory SAML 2.0 Assertion & Response Validation Checks

Signature validity proves only that the IdP signed an assertion at some time for some SP — without binding checks, an assertion issued for Service A can be replayed against Service B.

## Required fields on every SP login

- `Issuer`: must match the configured IdP `entityID` exactly.
- `Destination` (on `<samlp:Response>`) and `SubjectConfirmationData/@Recipient`: must match your exact Assertion Consumer Service (ACS) HTTPS URL.
- `Conditions/AudienceRestriction/Audience`: must include your exact SP `entityID` (reject missing `AudienceRestriction`).
- Time window: enforce `NotBefore <= now + skew` and `now - skew < NotOnOrAfter` on BOTH `<Conditions>` and `<SubjectConfirmationData>` with small bounded clock skew (typically <= 60–120 seconds); reject assertions missing `NotOnOrAfter`.
- `InResponseTo`: for SP-initiated SSO, store a high-entropy AuthnRequest ID in a signed/server-side session cookie bound to the browser and require `Response/@InResponseTo` AND `SubjectConfirmationData/@InResponseTo` to match it (preventing Login CSRF!). Disable unsolicited IdP-initiated SSO unless explicitly required and separately mitigated.
