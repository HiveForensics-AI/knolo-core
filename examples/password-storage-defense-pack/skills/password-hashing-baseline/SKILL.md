# Password Hashing Baseline

## Hazard

Fast hashes (MD5, SHA-1, plain SHA-256) and unsalted hashes let an attacker
test billions of guesses per second after a database leak. Reversible
encryption is not password hashing: a stolen key reveals every password.
Weak parameters and missing salts make rainbow tables and GPU cracking cheap.

## Baseline

1. Use a memory-hard password hashing function. Argon2id is the first choice;
   scrypt or bcrypt are acceptable where Argon2id is unavailable. PBKDF2 is a
   fallback only when FIPS constraints require it, with a high iteration count.
2. Give every password a unique random salt of at least 16 bytes from a
   cryptographic random generator. Store the full parameters and salt in the
   encoded hash, for example `$argon2id$v=19$m=65536,t=3,p=1$...`.
3. Calibrate cost on the production hardware to roughly 100-500 ms per
   verification. Set a memory cost that resists GPU attacks without exhausting
   request workers during a login burst.
4. Output a derived key of at least 32 bytes. Do not truncate hashes to fit a
   column or encode passwords with a lossy transform.
5. For Unicode passwords, apply a documented normalization (NFKC) and UTF-8
   encoding consistently at registration and login. Do not reject long
   passphrases; cap at a large size such as 1024 bytes to bound work.
6. Prefer passphrases and length over forced character classes. Check the new
   password against breached and common-password lists at registration.

## Review questions

- Is every stored password salted and hashed with a current algorithm?
- Can the encoded hash identify its algorithm and parameters without another
  database column?
- Does the application ever log, email, or return the plaintext password?
