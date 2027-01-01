# Trust demo console

A local page that asks a sample question, shows the citation, pack pin, and receipt, then shows verification fail after one word of the answer or one byte of the receipt is changed.

Verification shows that the answer and evidence match what was recorded. It does not prove that the content is true.

The demo uses the fictional legal starter pack by default. It binds only to `127.0.0.1`, checks `Host` and `Origin`, escapes displayed content, and writes only to a temporary directory. The original pack is not modified.

## Start

From the repository root, with Node.js 20+ and workspace packages built:

```bash
npm run build --workspace @knolo/core
npm run build --workspace @knolo/tools
node examples/trust-demo-console/server.mjs
```

The terminal prints a loopback URL. Open that address. Optional flags: `--pack <file>` and `--port <n>`.

Click **Ask** to try the first sample, then choose the conflict-check question and click **Ask** again. Edit a word or let **Change one word of the answer** pick one for you. The answer check should fail while the receipt still passes. **Reset** restores both checks.

The default pack has prepared answers for its two sample questions. Other questions and custom packs use the top retrieved passage. If the search finds no passage, there is no answer to edit. The default run stays offline.

## Test

```bash
node --test examples/trust-demo-console/test.mjs
```

The test covers a passing verification, a failed answer edit, a failed receipt tamper, reset, and a rejected foreign Host header.
