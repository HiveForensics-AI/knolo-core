# SSH security: host keys, clients, and the Terrapin attack

This note is an original summary of SSH's trust model and the practical
misconfigurations, including CVE-2023-48795 (Terrapin).

## Host key verification

The server's host key is the only thing that authenticates the server. The client
compares it to `known_hosts`:

- First connection: trust on first use (TOFU). A MITM on the first connection wins.
- Later connection with a different key: the client must refuse.
- `StrictHostKeyChecking=no` and `UserKnownHostsFile=/dev/null` silently accept a changed key. Do not ship them.
- Host certificates signed by a pinned CA (`@cert-authority`) scale better than per-host keys.

## Server authentication is separate from user authentication

The client authenticates the user to the server. The server authenticates itself to
the user with the host key. A password sent to an unverified server is a leaked
password.

## Key hygiene

- Ed25519 keys are small and fast; RSA keys need 3072 bits or more now.
- Passphrases on private keys, and an agent with a limited lifetime.
- `authorized_keys` options (`from=`, `command=`, `no-port-forwarding`,
  `restrict`) constrain a key.
- Agent forwarding exposes your agent socket on a remote host: any root there can use your keys. Prefer `ForwardAgent no` and `ProxyJump`.

## Terrapin (CVE-2023-48795)

The attack manipulates the sequence numbers during a ChaCha20-Poly1305 or
encrypt-then-MAC handshake extension (OpenSSH's `ext-info`), letting an attacker
delete a message (for example the initial server extension negotiation) without
detection. Mitigation: the `kex-strict-c-v00@openssh.com` and
`kex-strict-s-v00@openssh.com` strict KEX pseudo-algorithms, which reset sequence
numbers at NEWKEYS and forbid extra messages during the handshake. OpenSSH 9.6,
PuTTY 0.80, and others added it.

## Other pitfalls

- Weak `kex` or `mac` still offered: disable `diffie-hellman-group1-sha1`,
  `hmac-md5`, `ssh-rsa` (SHA-1 signatures).
- Username enumeration through timing or differing failure messages.
- Banner leakage of versions, though the identification string is required.
- `PermitRootLogin yes` and password authentication on an internet-facing server.
- Rekey limits: very long-lived connections with a single key.
