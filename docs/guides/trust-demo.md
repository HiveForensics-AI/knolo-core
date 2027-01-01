# Trust demo console

The local trust demo shows a sample question, its citation, pack pin, and
receipt, then shows verification fail after the answer or receipt is edited.

```bash
node examples/trust-demo-console/server.mjs
node --test examples/trust-demo-console/test.mjs
```

The server binds only to `127.0.0.1`. It checks `Host` and `Origin`, escapes
displayed content, and writes only to a temporary directory. The original
sample pack is not modified.

Answer edits use `knolo-verified-answer-v2`. The page also shows journal
status and lockfile history for the demo session, and it can download the
receipt report.

Verification shows that the answer and evidence match what was recorded. It
does not prove that the content is true.

See [`examples/trust-demo-console/README.md`](../../examples/trust-demo-console/README.md).
