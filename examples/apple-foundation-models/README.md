# Apple Foundation Models with a pinned Knolo image

A refund policy says “annual enterprise” in one chunk and “monthly” in
another. Can a local model drop “monthly” from a search and present the
annual rule? Try both lookups below. The second one must return a null
answer or fail closed.

The [Swift tool](KnoloSearch.swift) implements Apple's
[`Tool`](https://developer.apple.com/documentation/foundationmodels/tool).
One Node process owns the mount, policy, identity and audit directory.
It uses the local service returned by `createKnoloMcp` in process. The
private pipe between Swift and Node speaks a two-message JSON protocol.
There is no listening port, API key, remote model or vector store.

## Test the host on any platform

From a built checkout (see [Contributing](../../CONTRIBUTING.md)), run:

```sh
node --test examples/apple-foundation-models/smoke.mjs
```

The tests reuse the [support fixture](../google_adk_python/prepare-fixture.mjs).
They check policy, ranges, ambiguous and partial matches, a dropped qualifier,
selection attempts, a swapped receipt and a replaced image. On macOS and
Linux a stand-in executable also checks that a native failure after a valid
selection produces no output. This step needs neither Swift nor a model.

## Exercise the native tool offline

On Apple silicon with macOS 26+ and Xcode 26+, run these commands from the
repository root in the same terminal. The temporary directory holds the test
image, the local binary and the audit records.

```sh
demo="$PWD/examples/apple-foundation-models"
work="$(mktemp -d)"
cfg="$(node examples/google_adk_python/prepare-fixture.mjs "$work")"
xcrun swiftc -sdk "$(xcrun --sdk macosx --show-sdk-path)" \
  -swift-version 6 -parse-as-library -j 1 \
  -target arm64-apple-macosx26.0 "$demo/KnoloSearch.swift" -o "$work/lookup"
node "$demo/run.mjs" "$work/lookup" "$cfg"
```

This calls the actual Swift `Tool.call` four times without inference.
It checks a unique hit, split evidence, two matching chunks and a miss.
Expect `modelCalled: false`, the exact answer
`Annual enterprise refunds are available within 30 days.` and a citation
with `imageId: "support-policy"`, `objectId`, `stateRoot`, byte range
`[0, 55)` and a fresh `receiptId`. Match it against the corresponding
JSON file in `$work/audit`.

## Optional on-device generation

When the [system language model](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel)
is available, pass **required words** followed by the **question**.

```sh
node "$demo/run.mjs" "$work/lookup" "$cfg" --ask "enterprise refunds" \
  "What is the refund window for the annual enterprise plan?"
node "$demo/run.mjs" "$work/lookup" "$cfg" --ask "monthly refunds" \
  "Does the monthly plan have a refund window?"
```

Swift calls the tool with the literal keywords before asking the model.
Apple's `LanguageModelSession` receives that first reply, can call
`knolo_search` for more evidence, and generates a `Choice` between 0 and 4.
Repeated queries reuse the reply in this turn. A zero or an index the
model invented produces `{"answer":null}`. A forged selection sent directly
over the pipe, an unavailable model or failed verification stops the turn.

The first example can cite the annual policy. The second must abstain.
Generation can abstain even when a matching chunk exists. The offline
smoke above remains deterministic.

## Boundaries

- Use a trusted executable and config. The parent starts the executable
  with normal local user privileges. The pipe limits tool requests. It provides
  no OS sandbox. Avoid sensitive inputs. Arguments can appear in process
  listings, and the audit records include the tool queries.
- Use one fixed mount, auto-rebuild disabled and `maxHits` of at least two.
  The only permitted requests are `{"query":"enterprise refunds"}` (up to
  four queries of 256 UTF-8 bytes each) and a final `{"select":1}`.
  A ticket is a turn-local index. The host accepts only an issued index or zero.
- A ticket requires one authorized `all` hit. Knolo applies its usual search
  rules, including stopword removal. The host independently requires every
  user keyword in the returned text as a lowercased letter, mark or number
  token. Use short self-contained chunks. The host caps excerpts at 512 bytes
  or the configured limit, whichever is smaller. It abstains within three
  bytes of that cap to allow for a cut multibyte character.
- Before rendering, the host checks the image pin, replays the receipt,
  compares its recorded identity and digest, and re-reads the authorized
  byte range. Only the original text and host-built citation reach stdout.
  Integrity and keyword checks cannot establish relevance or truth. Read
  the quoted source before relying on it.

The example adds no runtime dependencies. Use the
[receipt bundle guide](../../docs/guides/receipt-bundle.md) to share
evidence after reviewing it for private data.
