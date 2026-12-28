# NIST SP 800-88r2 sanitization methods

Use this checklist to choose between clearing, purging, and destroying media, following NIST SP 800-88 Rev. 2 (Guidelines for Media Sanitization, September 2025). Sanitization renders access to target data on the media infeasible for a given level of effort; the method choice follows the confidentiality of the information, not the other way around. It is an engineering orientation, not a compliance certification or a substitute for the publication.

## The three methods, as the publication defines them

- Clear applies logical techniques to sanitize data in all user-addressable storage locations of an information storage medium (ISM), for protection against simple, non-invasive data recovery techniques using the same interface available to the user, such as the host interface. Clear is not appropriate for hard copy under any conditions, and it is typically applied through standard read and write commands, such as rewriting with a new value or using a menu option to reset the device.
- Purge applies physical or logical techniques that make recovery of target data infeasible using state-of-the-art laboratory techniques while preserving the medium in a potentially reusable state. When possible, the publication says, purge should be used instead of clear. IEEE 2883 is the reference for acceptable purge techniques per medium type, including overwrite approaches.
- Destroy renders target data recovery infeasible using state-of-the-art laboratory techniques and results in the subsequent inability to use the medium for storing data. Destroy is appropriate for all hard copy and most ISM, except logical or virtual storage, and a medium is not considered destroyed unless the media itself is damaged enough to prevent data access.

## Selection is driven by confidentiality and effort

The publication's model balances the level of effort an attacker would need against the sanitization cost, including tools, training, verification, and re-entering the medium into the supply stream. Higher confidentiality information calls for purge or destroy; media leaving organizational control call for stronger methods than media staying inside a controlled environment.

## Practices worth adopting verbatim

Record, for every media type the organization holds, which of the three methods is required before disposal, reuse, or return to lessor. Prefer purge over clear whenever the medium supports it. Treat hard copy and logical storage as special cases with their own methods. Never decide the method at the disposal desk; decide it when the data classification is set.

## Source trail

- NIST SP 800-88 Rev. 2, Guidelines for Media Sanitization, September 2025, Sections 3.1.1 through 3.1.3, [csrc.nist.gov/pubs/sp/800/88/r2/final](https://csrc.nist.gov/pubs/sp/800/88/r2/final), checked 2026-12-28.

This pack paraphrases public guideline material and does not reproduce it. The publication text prevails over this summary.
