# UndefinedBehaviorSanitizer (`UBSan`) Fail-Fast CI Rules

By default, `UBSan` prints a diagnostic message to `stderr` and **continues execution exiting with status `0`** — meaning a CI pipeline without `-fno-sanitize-recover=all` turns real signed-integer overflows, null-pointer dereferences, and misaligned loads into green builds!

## Mandatory UBSan CI configuration

- Always pass `-fsanitize=undefined -fno-sanitize-recover=all` (plus `UBSAN_OPTIONS="print_stacktrace=1:halt_on_error=1"`) so ANY undefined behavior terminates the test process immediately with a non-zero exit code and full stack trace!
- Add `-fsanitize=implicit-conversion,nullability,local-bounds` (on Clang) when auditing parsers, wire codecs, and crypto/compression engines where silent signed-to-unsigned truncation or sign-change bugs hide.
- Note on intentional unsigned wrapping: `-fsanitize=unsigned-integer-overflow` is NOT undefined behavior in C/C++ (and fires on intentional hash/checksum wraparound); enable it selectively on bounds-check arithmetic only, NOT blindly across hash functions!
