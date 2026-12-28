# NIST SP 800-88r2 cryptographic erase

Use this checklist when sanitizing encryption-capable media with cryptographic erase, following Section 3.2 of NIST SP 800-88 Rev. 2 (Guidelines for Media Sanitization, September 2025). Increasingly, information storage media (ISM) have integrated encryption and key-management capabilities, and under the correct conditions destroying the keys makes the target data inaccessible. It is an engineering orientation, not a compliance certification or a substitute for the publication.

## When cryptographic erase is sound

Cryptographic erase is only as strong as the key management behind it: the encryption must have been applied to the target data from the time it was written, and the destruction of the key material must itself be verifiable. If the keys are escrowed, backed up, or derived from weak material elsewhere, the erase has not sanitized the media. The publication treats cryptographic erase as the one technology-specific technique it names; other technology-specific techniques are out of its scope, and IEEE 2883 carries the per-medium detail.

## The conditions to check before relying on it

- The data was encrypted on write, not retroactively; plaintext copies never reached the medium unencrypted.
- The key material is identified, and every holder of it is included in the erasure, including escrow and backup copies.
- Key destruction is executed and verified the way a purge would be, with the evidence kept.
- The medium's firmware implements the erase to the standard claimed, and the drive reports success in a form the tool can capture.

## Practices worth adopting verbatim

Treat the key hierarchy as part of the media's data. Record which keys protect which media, so the erase plan is a lookup, not an archaeology exercise. Verify the erase the same way you verify a purge, and document the verification result per medium before the medium leaves control. Do not use cryptographic erase for anything but the lowest security categories of data unless the key management has been reviewed.

## Source trail

- NIST SP 800-88 Rev. 2, Guidelines for Media Sanitization, September 2025, Section 3.2 on cryptography and cryptographic erase, [csrc.nist.gov/pubs/sp/800/88/r2/final](https://csrc.nist.gov/pubs/sp/800/88/r2/final), checked 2026-12-28.

This pack paraphrases public guideline material and does not reproduce it. The publication text prevails over this summary.
