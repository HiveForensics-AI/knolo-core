# NIST SP 800-63-4 authenticator assurance levels

Use this checklist to pick and record the authenticator assurance level (AAL) a login flow needs, following SP 800-63B-4, the authentication volume of NIST SP 800-63-4 (final, July 2025). It is an engineering orientation, not a compliance certification or a substitute for the guideline text.

## What each level asserts

- AAL1 gives basic confidence that the claimant controls an authenticator bound to the subscriber account. Single-factor or multi-factor authentication is allowed. Verifiers SHOULD make multi-factor options available at AAL1 and encourage their use; the overall reauthentication timeout SHOULD be at most 30 days. For US federal verifiers, cryptography SHALL be validated at FIPS 140 Level 1 or higher.
- AAL2 gives high confidence that the claimant controls one or more authenticators bound to the account. It requires proof of possession and control of two distinct factors: either one multi-factor authenticator, or two single-factor authenticators where the combination SHALL include a physical authenticator plus either a password or a biometric comparison. At least one authenticator used at AAL2 SHALL be replay-resistant. Verifiers SHALL offer at least one phishing-resistant option at AAL2, and US federal agencies SHALL require phishing-resistant authentication for their staff, contractors, and partners. The overall reauthentication timeout SHOULD be at most 24 hours with an inactivity timeout of at most 1 hour.
- AAL3 gives very high confidence by proving possession of a key through a cryptographic protocol together with an activation factor or a password. Permitted types are multi-factor cryptographic authenticators, or single-factor cryptographic authenticators combined with a password or biometric comparison. The cryptographic authenticator SHALL have a non-exportable private key and SHALL provide phishing resistance. The overall reauthentication timeout SHALL be at most 12 hours, the inactivity timeout SHOULD be at most 15 minutes, and reauthentication equals initial authentication strength.

## Phishing resistance

The guideline defines phishing resistance as the authentication protocol preventing the disclosure of authentication secrets and valid authenticator outputs to an impostor verifier without relying on the vigilance of the claimant. Manual-entry authenticators, such as out-of-band secrets and one-time passwords, SHALL NOT be considered phishing-resistant because manual entry does not bind the output to the session; passwords and look-up secrets are also not phishing-resistant. Two methods are recognized: channel binding and verifier name binding, with channel binding considered more secure. WebAuthn/FIDO2 is the guideline's example of verifier name binding; client-authenticated TLS, as with PIV/CAC, is its example of channel binding.

## Synced passkeys

Some cryptographic authenticators let the subscriber copy the authentication secret to additional devices through a sync fabric; the guideline calls these syncable authenticators and allows them at AAL1 and AAL2. Because they need exportable private keys, syncable authenticators SHALL NOT be used at AAL3. If you offer synced passkeys, check the guideline's Appendix B sync-fabric requirements before claiming any level.

## Turn this into a release gate

For each login flow record: the claimed AAL with the guideline section; the authenticator types used; which factor combinations satisfy AAL2; the phishing-resistant option offered at AAL2 (and required at AAL3); replay resistance; reauthentication and inactivity timeouts; and the FIPS 140 posture where it applies. Reject any design that calls an OTP or out-of-band secret phishing-resistant.

## Source trail

- SP 800-63B-4, Authentication and Authenticator Management, [pages.nist.gov/800-63-4/sp800-63b.html](https://pages.nist.gov/800-63-4/sp800-63b.html), level definitions in Sections 2.1-2.3, phishing resistance in Section 3.2.5, PSTN restriction in Sections 3.1.3.3 and 3.2.9, checked 2026-12-28.
- NIST SP 800-63-4 (base document), [pages.nist.gov/800-63-4](https://pages.nist.gov/800-63-4/), final version released July 2025, checked 2026-12-28.

This pack paraphrases public guideline material and does not reproduce it. The guideline text prevails over this summary.
