---
name: hsm-pkcs11-session-pooling-and-recovery
description: Avoid HSM lockups and PKCS#11 session leaks by bounding pooled sessions, handling CKR_SESSION_HANDLE_INVALID, and guarding process forks.
---
# HSM PKCS#11 Session Pooling & Error Recovery

## Runtime Operations
- Never share a single `pkcs11` session handle across concurrent threads without external locking; maintain a bounded session pool sized below the HSM partition slot limit.
- Re-initialize `C_Initialize` after `fork()` in worker processes because PKCS#11 handles are invalid across forked child processes.
- Detect `CKR_DEVICE_ERROR`, `CKR_TOKEN_NOT_PRESENT`, and `CKR_SESSION_CLOSED` to trigger bounded exponential-backoff reconnects without logging slot PINs.
