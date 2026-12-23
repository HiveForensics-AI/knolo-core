# Defeating XML Signature Wrapping (XSW)

XML Signature Wrapping (XSW1–XSW8) exploits a mismatch between the XML element whose signature was verified (`Reference URI="#id"`) and the XML element the application subsequently extracts `NameID` or attributes from (such as `getElementsByTagName("Assertion")[0]`).

## Mandatory XSW invariants

- Verify the XML signature FIRST against the pinned IdP X.509 signing certificate (NEVER trust an embedded `<ds:KeyInfo><ds:X509Certificate>` from the untrusted SAML response!).
- Enforce strict ID uniqueness across the entire XML document BEFORE signature verification so an attacker cannot duplicate `ID="_abc"` on both a genuine signed assertion and an unsigned forged assertion.
- Extract `NameID`, attributes, `Conditions`, and `SubjectConfirmationData` EXCLUSIVELY from the exact DOM node referenced by the verified `<ds:Reference URI="#...">` (either the verified `<samlp:Response>` root or the exact verified `<saml:Assertion>` direct child) — NEVER re-query the raw XML document with loose `//Assertion` XPath expressions!
- Reject responses containing multiple `<saml:Assertion>` elements when your SP expects a single assertion, and enforce strict schema/position checks (`Response/Assertion` or `Response/Signature`).
