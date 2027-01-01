# Review a receipt export offline

Use this report to check which pack and which passages a search returned.
A reviewer can read the HTML in a browser without installing Knolo. To check
the report independently, the reviewer also needs the export, Knolo and the
original pack images.

## Create the report

Run these commands in a directory with your `knolo-mcp.json`, its audit log
and the mounted image. Choose fresh output names.

```sh
knolo receipt export --all --config knolo-mcp.json --redact --out january
knolo receipt report --from january --out january.html \
  --pack ./skills.v5 --title "January receipt review"
knolo receipt report verify --from january --report january.html \
  --pack ./skills.v5
```

Open `january.html` in a browser. Match the pack number on a receipt to the
image digest and state root at the top. Each verified row shows the question
and its source paths or object IDs. Byte ranges include the start and exclude
the end. A successful search with no returned passages says "No cited
passages."

Repeat `--pack` for several local images. Without it, both commands look
up the recorded byte digest in the local Knolo cache. Batch exports do
not contain the image bytes. Neither command downloads a missing image.

## Compare two exports

```sh
knolo receipt report --from january --previous december \
  --out changes.html --pack ./skills.v5
knolo receipt report verify --from january --previous december \
  --report changes.html --pack ./skills.v5
```

The comparison lists new receipt IDs and changes to pack pins. It checks
the previous bundles against their manifest. Only the current receipts
are replayed against their images. Supply the same previous export when
checking a comparison.

## Read a failed check

Report creation keeps failed rows visible. A changed bundle, a missing
image or a failed replay will make `report verify` exit nonzero. Each
current bundle must match its manifest entry. Knolo then checks the
pack and replays the query and its access decision. Verification regenerates
the report with the saved title and time and compares the entire HTML file.

The report has no signature. Keep a trusted copy of the export or its
manifest digest separately. A successful check identifies the evidence
used and says nothing about whether the source is correct.

## Before sharing

`--redact` removes the caller from the [exported bundle](receipt-bundle.md).
The report omits the caller, principal, audit directory and source text.
It withholds fields that look like local paths or credentials. Review the
questions, title, pack references and source names before sharing. They
can still contain private information. The export itself contains metadata
that the report leaves out.
