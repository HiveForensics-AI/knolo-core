# Korean business days pack

A small Knowledge Pack for one question agents get wrong: **when is this due
in Korea?**

Korean deadlines run on business days, and seven of the 22 public holidays in
2026 move every year because they follow the lunar calendar: the three Seollal
days (Feb 16-18), Buddha's Birthday (May 24) and the three Chuseok days
(Sep 24-26). An agent that
adds "three business days" to a date, or that reuses last year's Chuseok
date, gives a confident wrong answer. This pack carries the calendar rules,
the substitute-holiday logic and three worked examples, as a pinned image an
agent can mount over MCP and cite with a receipt.

```
skills/korean-business-days/SKILL.md          rules and worked examples
skills/korean-business-days/holidays-2026.md  2026 holiday table with the article for each day
receipts/korean-business-days.receipt.json    exported query receipt bundle
receipts/verified-answer.json                 knolo-verified-answer-v1 for that bundle
verify.mjs                                    rebuild, pin check, receipt verify and cite
```

## Pin

| Field | Value |
| --- | --- |
| byteSha256 | `aa16a22f73c50c771bf4088ba8e5637b4f4251a6f9d7d34aea88cd3d0cea74b2` |
| stateRoot | `sha256-9d686cfca2a5bd707270fcb5104ee938684926a35415f0d224cc177d18723588` |

The build is deterministic. The same two Markdown files produce these bytes on
another machine, so the receipt below can be checked against a rebuild rather
than against a file we hand you.

## Check it

```bash
npm install
npm run build
node examples/korean-business-days/verify.mjs
```

That script builds the pack in a temporary home, compares the image hash and
state root with the pin, verifies the bundle, and cites it:

```
image   sha256-aa16a22f73c50c771bf4088ba8e5637b4f4251a6f9d7d34aea88cd3d0cea74b2
state   sha256-9d686cfca2a5bd707270fcb5104ee938684926a35415f0d224cc177d18723588
bundle  sha256-95295e452ea408fbdc5729406ed2d07a4bfc79ec92d66588121421d07da77374
receipt verify and cite: ok
```

The verify report for the shipped bundle:

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_042d910f2a5d4302ac9df809",
  "byteSha256": "aa16a22f73c50c771bf4088ba8e5637b4f4251a6f9d7d34aea88cd3d0cea74b2",
  "stateRoot": "sha256-9d686cfca2a5bd707270fcb5104ee938684926a35415f0d224cc177d18723588",
  "principal": "box:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

## Use it

```bash
mkdir -p ~/skills ~/managed-skills
cp -r examples/korean-business-days/skills/korean-business-days ~/skills/
node packages/box/bin/knolo-box.mjs init \
  --config ~/box.config.json --skills ~/skills --managed-skills ~/managed-skills
node packages/box/bin/knolo-box.mjs build --config ~/box.config.json
node packages/mcp/bin/knolo-mcp.mjs --config ~/.knolo/box/knolo-mcp.json
```

A host that asks the bundled question through `knolo_search` gets the worked
examples and a receipt id:

```json
{"query": "three business days from December 24 2026"}
```

The example answer, from the pack's own text: December 25 is Christmas and
December 26–27 are the weekend, so days one to three are December 28, 29 and
30, and a three-business-day review is due **Wednesday 2026-12-30**.

## What the receipt shows, and what it does not

`receipt verify` replays the query against the pinned image and reports
`record-and-replay` with `decision: allow`. That shows the bundle, the image
and the answer belong together. It does not prove the calendar rules are
correct for a future year: lunar dates and ad hoc holidays are published per
year, and the pack says so.

## Sources

- 관공서의 공휴일에 관한 규정, Presidential Decree 36290, in force 2026-05-01
  (Articles 2 and 3), for the holiday list and the substitute-holiday rule.
- 2026 월력요항, Korea Astronomy and Space Science Institute, for the lunar
  dates and the June 3 election day.
- Checked 2026-12-11. The pack tells the reader not to reuse the table for
  2027 without checking that year's notice.

## License

Apache-2.0, the license of this repository.
