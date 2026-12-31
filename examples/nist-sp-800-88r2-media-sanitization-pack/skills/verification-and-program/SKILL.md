# NIST SP 800-88r2 verification and sanitization program

Use this checklist to make sanitization verifiable and repeatable, following the program sections of NIST SP 800-88 Rev. 2 (Guidelines for Media Sanitization, September 2025), including its sanitization verification and sanitization validation sections. A sanitization event that no one can evidence is, for audit purposes, the same as one that never happened. It is an engineering orientation, not a compliance certification or a substitute for the publication.

## Verification and validation are two different checks

The publication separates sanitization verification, checking the results of a sanitization action, from sanitization validation, checking the procedure itself. Verify each sanitized medium's result; validate the method and tooling so the procedure can be trusted for the next media. One tells you this drive is clean; the other tells you your process produces clean drives.

## Program practices worth adopting verbatim

- Record every sanitization decision: which medium, which method, why that method for its confidentiality level, who performed it, and when.
- Run verification on sanitized media before they leave control, and keep the verification output with the record.
- Define the roles in advance: system owners decide the confidentiality category, sanitization staff execute, and someone independent checks the record.
- Include hard copy, flash, magnetic, and logical or virtual media in the same program, each with its own chosen method.
- Budget for the cost of tools, training, and verification when choosing between clear, purge, and destroy, not only for the act itself.

## Source trail

- NIST SP 800-88 Rev. 2, Guidelines for Media Sanitization, September 2025, program sections including 4.5.1 (Sanitization Verification) and 4.5.2 (Sanitization Validation), [csrc.nist.gov/pubs/sp/800/88/r2/final](https://csrc.nist.gov/pubs/sp/800/88/r2/final), checked 2026-12-28.

This pack paraphrases public guideline material and does not reproduce it. The publication text prevails over this summary.
