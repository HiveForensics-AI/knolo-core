# CTAP2 Attestation Formats and FIDO Metadata Service (MDS3)

Attestation cryptographically proves authenticator make/model (`AAGUID`) during registration, NOT user identity — enable `attestation: "direct"` only when your policy actually validates certificates against FIDO MDS3 or an enterprise allowlist.

## Validating attestation safely

- Verify the exact attestation statement format (`packed`, `tpm`, `android-key`, `android-safetynet`, `apple`, `fido-u2f`, `none`) and check certificate chain trust against signed FIDO MDS3 BLOB entries (refreshing MDS3 metadata regularly and verifying the MDS3 JWT signature + `nextUpdate` timestamp!).
- Check `statusReports` in MDS3 for `REVOKED`, `USER_VERIFICATION_BYPASS`, `ATTESTATION_KEY_COMPROMISE`, or `UPDATE_AVAILABLE` before permitting enrollment of an `AAGUID` in regulated environments.
- Never block consumer users with `attestation: "none"` (or browsers that anonymize attestation for privacy) unless your enterprise threat model mandates managed hardware keys exclusively.
