# RubyLLM

Use [RubyLLM's stdio MCP client](https://rubyllm.com/mcp/) to look up a
passage in one mounted image. The host decides which config and image to
use. The tool takes only a query. A later review can open the same range
without running the search again.

## Keep the reference with the answer

Run the [Ruby example setup](../../examples/ruby_llm/README.md) first. In
a script at the repository root, using the shared support fixture:

```ruby
require "json"
require_relative "examples/ruby_llm/knolo"

options = { config: ENV.fetch("KNOLO_MCP_CONFIG"), image_id: "support-policy" }

saved = Knolo.open(**options) do |reader|
  tool = Knolo::Lookup.new(reader)
  hit = tool.call(query: "enterprise refunds")
  abort "No passage found" unless hit.fetch("found")

  puts hit.fetch("text")
  JSON.generate(hit.slice("reference", "receiptId"))
end

# A separate process can do this later with a copy of saved.
record = JSON.parse(saved)
Knolo.open(**options) do |reader|
  puts reader.read(record.fetch("reference"))
end
```

Both calls print the annual refund rule. The reference includes the image
ID, state root, object ID and byte offsets. Keep the original reference
from the tool alongside the application record. The host can retain it
without storing a second copy of the source passage.

In a RubyLLM application, register the tool with
`chat.with_tools(Knolo::Lookup.new(reader))` and finish the chat inside the
`Knolo.open` block. The block closes the MCP subprocess on success or error.
A model call can send tool output to the configured provider. Use an
appropriate provider for the data in the mount.

## What the checks mean

- `knolo_status` and `knolo_verify` must agree on a ready, valid mount.
- A `knolo_search` hit must carry the matching query receipt. A miss returns
  `{"found":false}`. The query receipt ID can be used to locate the audit
  record. An ID alone does not verify a receipt or establish a claim.
- `knolo_get` must return exactly the referenced range at the requested
  root. If the image has changed, keep the old citation and surface
  `STATE_ROOT_MISMATCH`. A fresh search would describe a new result.
- `AUDIT_UNAVAILABLE` is an error. Restore a writable audit directory
  before trying again. Do not treat this as an empty search.

For portable verification, follow [the receipt bundle guide](../guides/receipt-bundle.md).
For mount and policy details, see [@knolo/mcp](../../packages/mcp/README.md).
