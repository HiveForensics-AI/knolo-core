# SSH transport and key exchange (RFC 4253)

SSH is a family of protocols: transport (RFC 4253), user authentication (4252), and
connection (4251). This note is an original summary of the transport layer.

## Protocol start

1. TCP connection.
2. Identification string: `SSH-2.0-<softwareversion> comments` from each side,
   terminated by CRLF. The server may send lines before it.
3. Binary packet protocol begins.

## Binary packets

```
uint32  packet_length
byte    padding_length
byte[n1] payload
byte[n2] random padding
byte[m]  mac
```

Each packet is encrypted (after NEWKEYS) and the MAC covers the sequence number and
the plaintext packet. Sequence numbers are 32-bit counters that are never reset, not
even after rekeying.

## Key exchange

Both sides send `SSH_MSG_KEXINIT` with name-lists: `kex_algorithms`,
`server_host_key_algorithms`, `encryption_algorithms_c2s/s2c`, `mac_algorithms`,
`compression_algorithms`, and languages. The first algorithm on the client's list
that the server also supports is chosen (client preference wins).

Common `kex`: `curve25519-sha256` (RFC 8731), `ecdh-sha2-nistp256`,
`diffie-hellman-group14-sha256`. Common host keys: `ssh-ed25519`,
`ecdsa-sha2-nistp256`, `rsa-sha2-256`.

The exchange computes a shared secret `K`, then
`H = hash(V_C, V_S, I_C, I_S, K_S, e, f, K)` is the exchange hash. The server signs
`H` with its host key; `K_S` is the server host public key blob. The session id is
the first `H`.

## NEWKEYS and keys

After `SSH_MSG_NEWKEYS`, keys are derived from `K` and `H` with the hash function:

```
HASH(K || H || "A" || session_id) -> IV c2s
... "B" -> IV s2c, "C" -> key c2s, "D" -> key s2c, "E" -> integrity c2s, "F" -> integrity s2c
```

Extended key derivation for chacha20-poly1305 and for longer keys appends `K1 = HASH(K || H || X)` iteratively.

## Rekeying

Either side can send `KEXINIT` again after a volume or time limit. The sequence
numbers continue across the rekey, which matters for the Terrapin attack (see the
security note).
