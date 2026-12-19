# Foodservice yield and pack-size costing pack

A Knowledge Pack for a question restaurant and foodservice buyers ask every week:
**what does this ingredient actually cost per portion?**

Supplier packs carry gross weight, and kitchens cook edible weight. The gap
between the two is a thaw loss, a glaze, a drain weight or a peel, and an answer
computed on the gross figure is wrong by the amount of that loss. The second
common error is comparing a case price with another case price when the two
packs hold different amounts. This pack carries the rules, the sequence in which
losses apply, the Korean trade units that are not standard measures, and five
worked examples with the arithmetic shown.

```
skills/foodservice-costing/SKILL.md        rules, procedure, five worked examples
skills/foodservice-costing/pack-sizes.md   trade units, traps, supplier questions
costing.mjs                                the arithmetic behind the examples
costing.test.mjs                           recomputes every example in the pack
receipts/foodservice-costing.receipt.json  exported query receipt bundle
receipts/verified-answer.json              knolo-verified-answer-v1 for that bundle
verify.mjs                                 rebuild, pin check, receipt verify and cite
```

## Pin

| Field      | Value                                                                     |
| ---------- | ------------------------------------------------------------------------- |
| byteSha256 | `e1b69ae988bfea935652542cdaf1afbd19bd9e820c8d9051a64612e521e7ce19`        |
| stateRoot  | `sha256-758594dad90afed6f4192909c12657ec96128a2133ec91a7769c4a36dc5e4c2a` |

The build is deterministic. The two Markdown files produce the same image bytes
on another machine, so the receipt can be checked against a rebuild rather than
against a file we hand you.

## Check it

```bash
npm install
npm run build
node --test examples/foodservice-costing/costing.test.mjs
node examples/foodservice-costing/verify.mjs
```

`verify.mjs` builds the pack in a temporary home, compares the image hash and
state root with the pin, verifies the bundle, and cites it:

```
image   sha256-e1b69ae988bfea935652542cdaf1afbd19bd9e820c8d9051a64612e521e7ce19
state   sha256-758594dad90afed6f4192909c12657ec96128a2133ec91a7769c4a36dc5e4c2a
bundle  sha256-fbcc1bdf4dc68a239a1fd4f01b6e8402cb7487809cef26044d0e2a7981affed7
receipt verify and cite: ok
```

The verify report for the shipped bundle:

```json
{
  "ok": true,
  "version": "knolo-receipt-bundle-v1",
  "type": "openclaw-knolo-query-v1",
  "receiptId": "qr_2adeafa0a84d4e20ab9a63ef",
  "byteSha256": "e1b69ae988bfea935652542cdaf1afbd19bd9e820c8d9051a64612e521e7ce19",
  "stateRoot": "sha256-758594dad90afed6f4192909c12657ec96128a2133ec91a7769c4a36dc5e4c2a",
  "principal": "box:reader",
  "redactedCaller": false,
  "integrity": "record-and-replay",
  "decision": "allow"
}
```

`costing.test.mjs` recomputes the five examples in the pack. Change a rule and
the test fails, which is the point: the document and the arithmetic have to
agree.

## Use it

```bash
mkdir -p ~/skills ~/managed-skills
cp -r examples/foodservice-costing/skills/foodservice-costing ~/skills/
node packages/box/bin/knolo-box.mjs init \
  --config ~/box.config.json --skills ~/skills --managed-skills ~/managed-skills
node packages/box/bin/knolo-box.mjs build --config ~/box.config.json
node packages/mcp/bin/knolo-mcp.mjs --config ~/.knolo/box/knolo-mcp.json
```

A host that asks the bundled question through `knolo_search` gets the worked
example and a receipt id:

> A 10 kg case of frozen chicken thigh costs 89,000 won and loses 8 percent to
> thawing. What does a 120 g portion cost, and what is the cost per 100 g of
> edible meat?

The pack answers 967.4 won per edible 100 g and 1,161 won for a 120 g portion,
and says in the same place that the case price is not the edible kilogram price.

## What this pack does not do

It does not set a yield for an ingredient. Yield is a property of the supplier
and the season, so the pack requires the figure to come with the pack or to be
written down as an assumption. It also does not value a menu: food cost share
and menu price are business choices, and the pack only shows the arithmetic
between the two.

A receipt is an integrity check. It does not mean the numbers in an answer are
true for a particular supplier.

---

## License

Apache-2.0
