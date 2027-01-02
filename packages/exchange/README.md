# @knolo/exchange

Host transport for a KIP-0028 offer. `@knolo/core` verifies the signed offer
and the V5 image. This package opens TLS, checks receive policy, and writes
the verified bytes into the content-addressed cache. npm `latest` is
`@knolo/exchange@0.1.3`. `@knolo/exchange@0.1.0` has no relay.

Pull and import do not adopt the image into a store, write `knolo.lock.json`,
or call Knolo Hub.

```bash
knolo exchange serve --config exchange.json
knolo exchange offer ./knowledge.knolo --to agent-b --config exchange.json
knolo exchange offer ./knowledge.knolo --to agent-b --via https://127.0.0.1:8443 --config exchange.json
knolo exchange pull <offer-id> --from agent-a --config exchange.json
knolo exchange pull <offer-id> --from https://127.0.0.1:8443 --config exchange.json
knolo exchange relay --config relay.json
knolo exchange export ./knowledge.knolo --to agent-b --out ./handoff --config exchange.json
knolo exchange import ./handoff --config exchange.json
knolo exchange adopt <receipt-id> --store <file> --home <dir> --config exchange.json
knolo exchange inspect <receipt-id> --home <dir> [--config exchange.json]
```

`serve` binds the address in `listen` and writes `endpoint.json` in the store
directory. `offer` copies the image into that store and registers the signed
offer on the local server. `offer --via` uploads the image and the signed
offer to a relay instead, and does not need a local `serve` process. `pull`
downloads from a configured peer or from an `https://` URL, checks the
SHA-256 and state root, then writes `~/.knolo/cache/sha256/<sha256>.knolo`
and a receipt under `~/.knolo/exchange/receipts/`. `export` writes
`<sha256>.knolo` into a directory before atomically publishing `offer.cbor`.
If writing the new image fails, an existing usable handoff remains unchanged.
`import` checks that directory and
writes the same cache and receipt. Neither command opens a socket.

`adopt` reads the cached image named by a recipient receipt. It opens a new
store, or fast-forwards a store that is directly behind that image. `equal`
leaves the file unchanged. `local-ahead` and `diverged` leave the file
unchanged and fail. The command does not call Knolo Hub.

Receive policy is `exchange.json`. An offer outside that policy is refused
before the image bytes are kept. Shipped configs keep `adopt` at `deny`.
The command runs only when that field is `allow`.

A later pull of a different offer for a digest already in the cache checks
the signature, recipient, expiry, and receive policy, then hashes the cached
file. A match skips the blob route and still writes a receipt for that offer.
A mismatch leaves the cached file in place until a newly downloaded image
verifies.

A capsule is a KIP-0029 proof for objects inside an image that already has
a verified offer. `attachExchangeCapsule` checks that offer, then checks the
capsule against the offer's state root. It does not mount a store or adopt
the image.

## Configuration

Each agent has its own `exchange.json`. The package does not create one. This
is the file of `agent-a`, which exchanges images with `agent-b`. Relative
paths start at the folder of the file.

```json
{
  "identity": {
    "principal": "agent-a",
    "keyId": "agent-a-1",
    "privateKeyPath": "agent-a.pem",
    "keyringPath": "keyring.json"
  },
  "listen": "127.0.0.1:8443",
  "tls": { "cert": "tls.crt", "key": "tls.key", "ca": "ca.crt" },
  "store": "store",
  "peers": {
    "agent-b": {
      "principal": "agent-b",
      "keyId": "agent-b-1",
      "url": "https://127.0.0.1:8444"
    }
  },
  "policy": {
    "receive": {
      "senders": ["agent-b"],
      "kinds": ["knowledge-image"],
      "maxBytes": 50000000,
      "namespaces": []
    },
    "adopt": "deny"
  }
}
```

- `listen`: `127.0.0.1`, `::1`, or `0.0.0.0`, with a port. `0.0.0.0` also
  needs `adminToken`, a secret string that `offer` sends to the local server.
- `tls.cert` and `tls.key`: the certificate and key `serve` presents.
  `tls.ca` is optional. It names the CA file that requests to a peer, a
  relay, and the local server trust instead of the system CAs. With
  self-signed certificates, that file holds the certificate of each of them.
- `store`: directory for `endpoint.json`, the offers, and their images.
- `peers`: the agents `--to` and `--from` can name. The name must equal
  `principal`, and `url` must be `https://`.
- `policy.receive`: the accepted senders, the only artifact kind, the largest
  image, and the accepted namespaces. An empty `namespaces` list accepts
  every offer. The CLI signs offers without a namespace, and a list with
  entries refuses those.

`keyring.json` holds the public key of this agent and of every peer:

```json
{
  "keys": [
    {
      "principal": "agent-a",
      "keyId": "agent-a-1",
      "publicKey": "<public key of agent-a>"
    },
    {
      "principal": "agent-b",
      "keyId": "agent-b-1",
      "publicKey": "<public key of agent-b>"
    }
  ]
}
```

`publicKey` is the raw 32-byte Ed25519 key in base64. A key can also have
`notBefore`, `notAfter`, and `revokedAt` in Unix milliseconds. The private
key is an unencrypted PKCS#8 PEM file. This script writes one and prints the
public key for the keyring:

```js
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
writeFileSync('agent-a.pem', pem, { flag: 'wx', mode: 0o600 });
const spki = publicKey.export({ type: 'spki', format: 'der' });
console.log(spki.subarray(-32).toString('base64'));
```

## Relay

`knolo exchange relay --config relay.json` stores an offer and its image so
the sender can go offline. The recipient pulls later with `--from` set to
that relay's `https://` URL. The relay answers `GET /v1/offers/:id`,
`POST /v1/offers/:id/decision`, and `GET /v1/blobs/:sha256`. Upload is
`PUT /v1/blobs/:sha256` and then `POST /v1/offers`. Knolo Hub is not this
relay. There is no hosted relay.

`relay.json` sets:

- `listen`: `127.0.0.1`, `::1`, or `0.0.0.0`, with a port.
- `tls.cert` and `tls.key`: the certificate and key the relay presents.
- `store`: directory for the offer CBOR and the image blobs.
- `maxBytes`: largest image the relay accepts.
- `retentionMs`: how long an offer is kept after `expiresAt`. The sweep then
  removes that offer and a blob that no remaining offer names. A blob that
  never received an offer is kept until it is older than this period, and for
  at least 30 seconds, so the offer upload is not swept first.
- `senders`: offer `keyId` values allowed to upload. The list is a name
  filter. It is not a signature check. Anyone who can reach `listen` and
  name an allowed `keyId` can fill the store.

The relay checks that the offer CBOR is well formed, that `keyId` is on that
list, that the offer has not expired, and that the stored blob length and
SHA-256 match the offer. It does not verify the offer or the decision for
the recipient, does not mount an image, does not adopt, and does not rewrite
bytes. A changed blob is served as stored. The recipient still checks the
signature, the recipient, the expiry, the receive policy, the SHA-256, and
the state root, and refuses a blob that does not match. Shipped exchange
configs keep `adopt` at `deny`.
