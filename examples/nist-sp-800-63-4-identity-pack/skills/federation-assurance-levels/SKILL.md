# NIST SP 800-63-4 federation assurance levels

Use this checklist to pick and record the federation assurance level (FAL) a single sign-on flow needs, following SP 800-63C-4, the federation volume of NIST SP 800-63-4 (final, July 2025). It is an engineering orientation, not a compliance certification or a substitute for the guideline text.

## What each level requires

- FAL1 provides a basic level of protection and allows a wide range of use cases. The identity provider SHALL sign the assertion using approved cryptography and the relying party SHALL validate that signature with the IdP's verification key. The assertion SHALL be audience-restricted to a specific RP or set of RPs, and each RP SHALL enforce replay protection, accepting an assertion at most once. Injection protection and RP-initiated transactions are SHOULD-level at FAL1, and federated identifiers SHOULD NOT contain plaintext personal information.
- FAL2 keeps every FAL1 rule and hardens the transaction: injection protection becomes mandatory and the federation transaction SHALL be initiated by the RP; the audience restriction tightens to a single RP; the identifier rule hardens to SHALL NOT contain plaintext personal information; and trust agreements SHALL be pre-established, so subscriber-driven onboarding is no longer allowed. US federal IdPs at FAL2 and above SHALL protect assertion signing keys with mechanisms validated at FIPS 140 Level 1 or higher. The assertion is still a bearer assertion.
- FAL3 provides a very high level of protection, aimed at a compromised IdP: the RP SHALL verify that the subscriber is in control of an authenticator in addition to the assertion, satisfied either by a holder-of-key assertion or by a bound authenticator. Identifiers and keys for the CSP, IdP, and RP SHALL be established manually, each tied to that party's verification keys and delivered through a mechanism the trust agreement defines.

Higher levels subsume lower ones: a FAL3 process satisfies FAL2 and FAL1 requirements.

## Signaling and defaults

The trust agreement lets RPs set minimum IAL, AAL, and FAL values. The IdP SHALL state the resulting assurance levels in the assertion, including when a step-up request is not met, and a missing IAL claim means no IAL — an RP SHALL NOT default it to IAL1. Map every claim you rely on to a documented trust agreement and reject assertions whose assurance claims do not meet the floor for that RP.

## Subscriber-controlled wallets

The volume also defines a second IdP mode: software on a subscriber device, or a hosted service, that is issued signed attribute bundles by the CSP. Wallet flows have their own required fields, including the CSP issuer identifier and the IdP verification key inside the attribute bundle, and the subject identifier unless ephemeral provisioning or account resolution are used. At FAL3, keys on a device wallet SHALL be non-exportable and SHALL live in separate hardware or an embedded processor (a secure element, TEE, or TPM) that blocks export to the host and cannot be reprogrammed to allow extraction. An RP may accept wallet assertions without a direct CSP trust agreement by evaluating the CSP's public information, disclosing attribute purposes to the subscriber at runtime.

## Turn this into a release gate

For each federation flow record: the claimed FAL; the signing algorithm and key protection; audience restriction; replay protection; who initiates the transaction; whether identifiers leak plaintext personal data; and how the subscriber proves control at FAL3. Reject any design where an RP defaults a missing assurance claim to a lower level instead of failing.

## Source trail

- SP 800-63C-4, Federation and Assertions, [pages.nist.gov/800-63-4/sp800-63c.html](https://pages.nist.gov/800-63-4/sp800-63c.html), level requirements in Section 2, xAL signaling in Section 2.5, wallets in Section 3, checked 2026-12-28.
- NIST SP 800-63-4 (base document), [pages.nist.gov/800-63-4](https://pages.nist.gov/800-63-4/), final version released July 2025, checked 2026-12-28.

This pack paraphrases public guideline material and does not reproduce it. The guideline text prevails over this summary.
