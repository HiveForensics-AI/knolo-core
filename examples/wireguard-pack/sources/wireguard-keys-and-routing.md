# Keys, routing, and configuration

This note is an original summary of how WireGuard uses keys and how a peer is
configured (`wg` and `wg-quick`).

## Keys

- Each peer has a Curve25519 static key pair; the public key is what you share.
- The private key is 32 random bytes, usually base64. A weak or reused key breaks
  everything, and the private key must never be committed.
- A pre-shared key (`PresharedKey`) is mixed into the handshake. It adds a symmetric
  factor on top of the public-key exchange, useful against a future quantum break of
  the key exchange (it does not make the protocol post-quantum by itself).

## Peer configuration

```
[Interface]
PrivateKey = <client private>
Address    = 10.7.0.2/32
DNS        = 10.7.0.1

[Peer]
PublicKey  = <server public>
PresharedKey = <optional psk>
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint   = vpn.example.com:51820
PersistentKeepalive = 25
```

`AllowedIPs` is both a routing table (which destinations go into the tunnel) and an
access control list (which source addresses are accepted from that peer). Two
meanings in one field is the source of many misconfigurations:

- On the client, `0.0.0.0/0` means "default route through the tunnel".
- On the server, a peer's `AllowedIPs` must be exactly that peer's addresses, or one
  peer can spoof another's source.

## Interface management

`wg setconf`, `wg showconf`, and `wg-quick` apply configuration. The kernel
implementation (or wireguard-go) holds the state; `wg` is the control tool.

## MTU

The tunnel adds 60 bytes of overhead (IPv4) or 80 (IPv6) to the outer packet. An
inner MTU larger than the path MTU causes fragmentation or black-holes for TCP.
`wg-quick` sets MTU from the interface minus overhead; behind PPPoE or another tunnel
it must be lowered by hand.

## Roaming

The endpoint is updated from the authenticated source address of the last received
packet, so a laptop can move networks without reconnecting. That is a feature and a
reason to keep the handshake authentication intact.
