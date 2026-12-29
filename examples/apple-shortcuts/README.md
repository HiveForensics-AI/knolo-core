# Read a verified passage in Apple Shortcuts

An agent has sent a query receipt and a pack. You kept the citation separately.
Which words did the agent actually return? Add **Read Verified Knolo Passage**
to a macOS app to make that check a Shortcuts action. Its output is the text of
one recorded byte range, ready for **Show Result** or **Speak Text**.

## Run the action without installing an app

Use Xcode with Swift 6 and macOS 15.2 or later (JavaScriptCore needs the
`Uint8Array` base64 methods). From the repository root:

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
cd examples/apple-shortcuts
npm exec --yes --package=esbuild@0.28.2 -- esbuild Bridge/passage.mjs \
  --bundle --platform=browser --global-name=Knolo \
  --outfile=Sources/KnoloShortcuts/Resources/Passage.js
node Tests/fixtures.mjs
swift test
```

The build bundles the local core. Rebuild the resource after changing core
or the bridge. Only tests need the generated fixtures. The tests invoke
`perform()` with real `IntentFile` inputs. No model, signing or Shortcuts
registration is needed for that check.

## Use in an app

Add this directory as a local Swift package in Xcode and link the
**KnoloShortcuts** library to your macOS app target. Xcode 27.3 includes
the statically linked package's App Intents metadata automatically. Check
the app build log for **ExtractAppIntentsMetadata**. For a host that needs
explicit package discovery, include `KnoloShortcutsPackage.self` in the app's
`AppIntentsPackage.includedPackages` after importing `KnoloShortcuts`.

Build and run the host app. In Shortcuts, choose **Read Verified Knolo Passage**
from the app's actions and supply three local files. For a first run, use the
[Windows CI sample](../windows-node-ci-pack/verification/) with **Passage** set to **2**.

| Input           | File                  | Limit  |
| --------------- | --------------------- | ------ |
| Saved Citation  | `search.cite.json`    | 16 KiB |
| Query Receipt   | `search.receipt.json` | 1 MiB  |
| Knowledge Image | `skills.v5`           | 8 MiB  |

Connect **Show Result**. The 313-byte result begins with:

```text
source: skills/windows-line-endings/SKILL.md
locator: lines 6-11
```

Keep the citation and swap both other files for the corresponding
[EU sample](../eu-ai-act-engineering-readiness-pack/verification/).
The action stops with a citation mismatch. In your own workflow, keep the
[original citation](../../docs/guides/verified-answer.md) from a trusted source.
Shortcuts can supply the receipt and image at run time.

## What the check covers

- The action compares the SHA-256 of the exact receipt bytes to the citation.
  It calls core's [bundle verifier](../../docs/guides/receipt-bundle.md) in a
  fresh JavaScriptCore context, then checks the pack digest, state root and
  optional reference. Only the built-in module runs as code.
- Choose a one-based entry in `receipt.returned`. Query authorization alone
  does not grant read access. The action checks the committed policy again for
  `box:reader` and the `read` action on the selected chunk. It rejects empty
  or incomplete UTF-8 ranges. Node and network access are unnecessary at runtime.
- The action requests local device authentication. The sample assumes a Box
  reader. It cannot authenticate a receipt's author, establish freshness,
  detect substitution of all three files or prove an answer true. Treat text
  as potentially private, untrusted data. Review any downstream actions.
- Use small, known local files. Limits apply after Shortcuts supplies file
  data. Verification is in memory and can require several copies.
