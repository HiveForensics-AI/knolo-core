# User Presence (`UP`) vs User Verification (`UV`) Enforcement

Accepting `UP === 1` without checking `UV === 1` on a passwordless login turns a stolen unlocked laptop or hardware key into single-factor possession authentication.

## Strict Relying Party verification rules

- Always assert `flags & 0x01` (`UP`, User Presence) is set on every assertion (except specialized non-interactive protocols that explicitly do not apply to browser WebAuthn).
- For passwordless / passkey authentication or high-risk re-authentication (step-up MFA, wire transfer, key rotation), set `userVerification: "required"` in the challenge AND explicitly verify `flags & 0x04` (`UV`, User Verification) is set in the signed `authenticatorData` returned by the authenticator — NEVER rely solely on the client request parameter without verifying the signed `UV` bit server-side!
- On CTAP2 authenticators, understand `pinUvAuthProtocol` (v1 vs v2) and `alwaysUv`: when `alwaysUv` is enabled on enterprise security keys, even `uv: false` requests require PIN or biometric unlock before signing.
