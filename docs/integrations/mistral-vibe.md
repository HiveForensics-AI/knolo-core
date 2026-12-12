# Mistral Vibe

The [Knolo plugin](../../plugins/vibe-knolo/README.md) registers a read-only
stdio server and the [cite skill](../../plugins/vibe-knolo/skills/cite/SKILL.md).
Vibe owns the model. Review the files and tool permissions before installing
a [project plugin](https://docs.mistral.ai/vibe/code/cli/plugins).

## Try the two-plan fixture

After building `@knolo/core`, run
`node examples/google_adk_python/prepare-fixture.mjs`. Put the printed
absolute path in the installed plugin's `mcp.json`. Keep the generated
directory for this session. It holds `support.v5`, its policy and the audit
records. The monthly plan has a 14-day window, while the annual enterprise
plan has a 30-day window.

Ask `/knolo:cite Which refund window applies to the monthly plan?`.
Use `knolo_get` at the root of the selected result. For a portable citation,
use `@knolo/cli@6.2.11` to export the hit's query receipt to a new local file.
Substitute the actual id and absolute config path.

```sh
knolo receipt export RECEIPT_ID --config CONFIG_PATH --redact --out monthly.json
```

Supply the local bundle and `support.v5` to the skill. It checks the bundle
with `knolo receipt verify`, matches the hit, then runs `knolo receipt cite`.
The [helper](../../plugins/vibe-knolo/skills/cite/scripts/check-hit.mjs)
compares the receipt, image, object and root with the hit and hashes the
bundle bytes. It relies on the CLI for replay and authorization. The resulting
[verified answer](../guides/verified-answer.md) identifies the bundle and
pack pin. The wording of the answer still needs review.

Keep private questions and audit records local. A
[redacted receipt](../guides/receipt-bundle.md) retains the query, principal
and policy. Remove the demo directory when the server is disconnected and
you no longer need its evidence.
