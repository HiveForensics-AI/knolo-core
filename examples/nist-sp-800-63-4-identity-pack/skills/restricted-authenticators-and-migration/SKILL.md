# Restricted authenticators and migration off them

Use this checklist to review which authenticators NIST SP 800-63-4 (final, July 2025) restricts or bans, and to plan a migration. It is an engineering orientation, not a compliance certification or a substitute for the guideline text.

## What the guideline restricts or bans

- PSTN (phone network): use of the PSTN for out-of-band verification is restricted in SP 800-63B-4 Section 3.1.3.3, and restricted authenticators SHALL satisfy the requirements of Section 3.2.9, Restricted Authenticators. Verifiers SHALL ensure that alternative authenticator types are available to all subscribers, so a PSTN-based scheme cannot be the only option. Setting or changing the pre-registered phone number counts as binding a new authenticator, not a preference update. NIST may adjust the restricted status of out-of-band authentication using the PSTN as threats and the PSTN's technical operation evolve, so check the current text before relying on a phase-out date.
- Email: email SHALL NOT be used for out-of-band authentication at any level.
- Knowledge-based verification: KBV SHALL NOT be used for identity verification in SP 800-63A-4, so questions assembled from personal data cannot support identity proofing.
- Synced passkeys: syncable authenticators SHALL NOT be used at AAL3 because they need exportable private keys; they remain available at AAL1 and AAL2 under the guideline's sync-fabric requirements.

## Questions that decide a migration

1. Inventory every login and recovery path, including account recovery and helpdesk flows, and mark each one that uses a restricted or banned mechanism. Recovery paths count: a strong primary authenticator with a PSTN-based reset does not meet the intent.
2. For each restricted use, record the alternative authenticator types that are available to all subscribers, not only to users who own a second device or a hardware token.
3. For SMS or voice codes that remain, treat phone-number changes as a new authenticator binding with its own proofing and notification, and do not let a code sent to the old number authorize the change.
4. Confirm the numeric limits that gate the replacement: one-to-one biometric false match of 1 in 10,000 at a false non-match rate of 1 in 100; one-to-many false positive identification of 1 in 1,000; demographic false-match gap no greater than 25 percent; presentation-attack detection imposter acceptance below 0.07; document authentication false accept and reject rates at or below 0.1; and confirmation-code lifetimes of 10 minutes over the phone and 24 hours over email.
5. Keep the decision trail: the level claimed, the section relied on, the date the text was checked, and the owner who approved the exception.

## Source trail

- SP 800-63B-4, Authentication and Authenticator Management, [pages.nist.gov/800-63-4/sp800-63b.html](https://pages.nist.gov/800-63-4/sp800-63b.html), PSTN restriction in Sections 3.1.3.3 and 3.2.9, checked 2026-12-28.
- SP 800-63A-4, Identity Proofing and Enrollment, [pages.nist.gov/800-63-4/sp800-63a.html](https://pages.nist.gov/800-63-4/sp800-63a.html), KBV prohibition, biometric and document thresholds, checked 2026-12-28.
- NIST SP 800-63-4 (base document), [pages.nist.gov/800-63-4](https://pages.nist.gov/800-63-4/), final version released July 2025, checked 2026-12-28.

This pack paraphrases public guideline material and does not reproduce it. The guideline text prevails over this summary.
