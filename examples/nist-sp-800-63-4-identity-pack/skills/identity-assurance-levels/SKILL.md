# NIST SP 800-63-4 identity assurance levels

Use this checklist to pick and record the identity assurance level (IAL) an online service needs, following NIST SP 800-63-4 (final, July 2025) and its identity-proofing volume SP 800-63A-4. It is an engineering orientation, not a compliance certification or a substitute for the guideline text.

## Start from risk, not from the highest level

Record why a service needs to know who is on the other end: what the account can do, what fraud and harm look like, and what happens if an impostor gets in. Choose the lowest IAL that answers that question, and keep the decision with its citations. Do not default to IAL2 or IAL3 because a checklist or vendor says so.

## What each level asserts

- No proofing: the guideline's baseline is that there is no requirement to link the applicant to a specific, real-life person; attributes may be self-asserted or validated.
- IAL1 supports the real-world existence of the claimed identity and gives some assurance that the applicant is associated with it. Core attributes are validated against authoritative or credible sources, whether they came from evidence or were self-asserted. It is designed to limit highly scalable attacks such as automated enrollment, synthetic identities, and replay of compromised personal information. Any proofing type is allowed and biometric matching is optional.
- IAL2 requires collecting additional evidence and more rigorous processes for validating that evidence and verifying the identity, including enhanced confirmation that the applicant owns the presented evidence. It is designed to limit scaled and targeted attacks, basic evidence falsification, theft, and social engineering.
- IAL3 adds a trained CSP representative interacting directly with the applicant in an on-site attended session, plus the collection of at least one biometric characteristic. It targets sophisticated attacks, advanced falsification, repudiation, and advanced social engineering.

## Evidence strength

SP 800-63A-4 grades identity evidence as FAIR, STRONG, or SUPERIOR. In short: FAIR evidence was issued under formal procedures (for example bank customer-identification or mobile-network account opening) and carries a name plus at least one reference number, a facial image or other biometric characteristic, or enough attributes to uniquely identify the person; STRONG evidence was issued under written procedures subject to recurring oversight by regulatory or publicly accountable institutions and includes a portrait or other biometric; SUPERIOR evidence has attributes that are cryptographically protected and can be validated with approved cryptography against the issuer's signature, and its issuer ran an attended enrollment and identity-proofing process that confirmed physical existence. Check the volume's evidence-combination tables before claiming a level; pieces of weaker evidence do not add up to a higher one.

## Attributes and things the guideline rules out

Core attributes are first, middle, and last name; date of birth; and a physical or digital address, and a CSP also records a government identifier. Knowledge-based verification (KBV) SHALL NOT be used for identity verification, so quiz-style answers cannot support any level. Biometric systems that gate proofing have to meet the volume's numeric thresholds, including one-to-one false match of 1 in 10,000 at a false non-match rate of 1 in 100, one-to-many false positive identification of 1 in 1,000, a demographic false-match gap no greater than 25 percent, presentation-attack detection with an imposter attack presentation acceptance rate below 0.07, and document-authentication false accept and reject rates at or below 0.1. Confirmation codes sent over the phone are valid for 10 minutes and over email for 24 hours.

## Source trail

- NIST SP 800-63-4 Digital Identity Guidelines (base document), [pages.nist.gov/800-63-4](https://pages.nist.gov/800-63-4/), final version released July 2025, checked 2026-12-28.
- SP 800-63A-4, Identity Proofing and Enrollment, [pages.nist.gov/800-63-4/sp800-63a.html](https://pages.nist.gov/800-63-4/sp800-63a.html), assurance-level definitions in Section 1 and evidence strengths in Section 2.4.1.1, checked 2026-12-28.

This pack paraphrases public guideline material and does not reproduce it. The guideline text prevails over this summary.
