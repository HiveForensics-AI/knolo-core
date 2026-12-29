# HTTP Resilience Knowledge Pack (Apache-2.0)

A portable, deterministic **Knolo V5 Knowledge Image** (`http-resilience.v5`) covering production HTTP resilience practices: idempotency keys, exponential backoff with full jitter, `Retry-After` handling (RFC 9110), circuit breakers, and transactional outbox deduplication.

Licensed under **Apache-2.0** (see [`NOTICE`](./NOTICE)).

## Pinned Image Digests

| Field | Value |
|---|---|
| File | `http-resilience.v5` (`8109` bytes) |
| `sha256` | `sha256-3fecf3f0e42da855ddded9e1ce5b1c04265b3b7806690c304ede82900eaf9578` |
| `stateRoot` | `sha256-0fab90ebc903200ba4cbff3e4ae0ad74e0fb53a1cd9d3c38f6a691934ade825c` |
| `commitDigest` | `sha256-f4d70059f3da1c50f80dd9528bb6f8056c5160b057a6837b73a9efd15b03eba8` |
| Objects / Events | `5` objects (`4` `runbook`, `1` `checklist`), `5` `object.put` events |

> **Integrity note:** A receipt or `stateRoot`/`resultRoot` pin is an **integrity check** proving which bytes and query plan produced a result. It does **not** mean a claim is proven true.

## 1. Verify and Replay Locally (Zero External Dependencies)

```bash
python3 examples/http-resilience-pack/verify_and_replay.py
python3 -m unittest discover -s examples/http-resilience-pack -v
```

To confirm byte-for-byte reproducibility from `corpus/*.md`:

```bash
python3 examples/http-resilience-pack/build_pack.py
```

### Verified Local Output

```json
{
  "verified": true,
  "sha256": "sha256-3fecf3f0e42da855ddded9e1ce5b1c04265b3b7806690c304ede82900eaf9578",
  "stateRoot": "sha256-0fab90ebc903200ba4cbff3e4ae0ad74e0fb53a1cd9d3c38f6a691934ade825c",
  "commitDigest": "sha256-f4d70059f3da1c50f80dd9528bb6f8056c5160b057a6837b73a9efd15b03eba8",
  "queries": [
    {
      "query": "FROM runbook WHERE meta.topic = \"idempotency\" SEARCH \"idempotency-key\" LIMIT 5",
      "planRoot": "sha256-df73c06398cbd445d14a6c959a91a587507a3b93576c25a620a8fc592e8fe192",
      "resultRoot": "sha256-19a84f79a7ed649c3083e57d5f570d21a5375efd0012af8aba09cc945ff12397",
      "hits": [
        {
          "objectId": "sha256-170953218da4ddb80979314cd34fa819db30ffcc0a1451241032075e12ba541b",
          "kind": "runbook",
          "source": "corpus/idempotency-keys.md"
        }
      ]
    },
    {
      "query": "FROM * WHERE meta.severity = \"critical\" ORDER BY meta.priority ASC LIMIT 5",
      "planRoot": "sha256-d3c4d88c0c33d0ff27f11bcb93b747be648f5a60ba1970e5527772a1ebdc0c99",
      "resultRoot": "sha256-ab5b2a7ba6546b4c5a307563955a16106d49592fe7b4d66961582fc406680960",
      "hits": [
        {
          "objectId": "sha256-170953218da4ddb80979314cd34fa819db30ffcc0a1451241032075e12ba541b",
          "kind": "runbook",
          "source": "corpus/idempotency-keys.md"
        },
        {
          "objectId": "sha256-327f640640a8265a83a3c1ed4453973ba907a58dbdac17a9fa0ee972f68f204c",
          "kind": "checklist",
          "source": "corpus/outbox-deduplication.md"
        }
      ]
    },
    {
      "query": "FROM runbook WHERE meta.rfc = \"rfc9110\" ORDER BY meta.priority ASC LIMIT 5",
      "planRoot": "sha256-1a1a21851bb96a92dec971a65320b0f33c8f782f907ddbfea0e51e1815d49717",
      "resultRoot": "sha256-5e5757037699fb06239e73fb41c30fd5974f062adafd60050d417da2c31bbbf7",
      "hits": [
        {
          "objectId": "sha256-f225a3834c12357f0534d87903cfd784a9dfab3191e09c8bcb6b4fcef43c5d81",
          "kind": "runbook",
          "source": "corpus/retry-backoff-jitter.md"
        },
        {
          "objectId": "sha256-d7c24318fe91431bd3f46b542d67413b57f2d5ec1c827fb8793c0ab66f628cad",
          "kind": "runbook",
          "source": "corpus/retry-after-headers.md"
        }
      ]
    }
  ],
  "tamperRejected": true
}
```

## 2. Mount Pinned over MCP (`@knolo/mcp@0.2.4`)

```bash
npx -y @knolo/mcp@0.2.4 --config examples/http-resilience-pack/knolo-mcp.json
```

## 3. Portable Receipt Workflow (`@knolo/cli@6.2.11`)

After running a `knolo_search` against the mounted pack (see `docs/guides/receipt-bundle.md` and `docs/guides/verified-answer.md`):

```bash
knolo receipt export <receipt-id> --out receipt-bundle.json --redact
knolo receipt verify receipt-bundle.json --image examples/http-resilience-pack/http-resilience.v5
knolo receipt cite receipt-bundle.json
```
