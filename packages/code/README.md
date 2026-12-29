# @knolo/code

Local V4 code Knowledge Image for Grok Build. The host owns the model. Retrieval is lexical. There is no embedding call.

## Install in Grok Build

Node.js 20 or newer must be on `PATH`.

```bash
grok plugin install HiveForensics-AI/knolo-core#plugins/knolo-code --trust
```

That command installs the skill and the `knolo-code` MCP server. The server runs `npx -y @knolo/code@0.1.3 mcp`. The first start downloads this package. If the server is marked failed, set `MCP_TIMEOUT=120000` and reload MCP servers.

`@knolo/code@0.1.3` is published on npm as `latest`. A machine without this repository loads it with `npx -y @knolo/code@0.1.3 mcp`. The registry check is in [the code image doc](../../docs/code/README.md).

In the Plugins UI, add the marketplace `HiveForensics-AI/knolo-core`, install `knolo-code`, and trust it when asked.

## What the tools return

Each tool returns compact JSON: chunk text, path, line range, kind, id, `tokenEstimate`, and a receipt.

`code-image-tokens-v1` is `ceil(utf8ByteLength / 4)` of the returned chunk text. It is the comparison unit for the savings number below. It is not a model tokenizer.

| Tool                   | Result                                                     |
| ---------------------- | ---------------------------------------------------------- |
| `code_image_status`    | Whether `<root>/.knolo/workspace.pin.json` exists          |
| `code_image_build`     | Rebuilds `workspace.knolo` and the pin                     |
| `code_image_structure` | Signatures, exports, and type names for one file or symbol |
| `code_image_query`     | Up to `topK` chunks, default 5, with a `receipt-v1`        |
| `code_image_expand`    | One chunk, or a UTF-8 byte range inside it                 |

`code_image_query` calls `queryWithReceipt` with query expansion off, graph expansion off, and semantic off, then `verifyReceipt`. Structure and expand receipts are `code-image-block-v1`: `packDigest` plus the block source digest. A pin mismatch or a failed receipt returns `ok: false` and no chunk text.

The pin stores the file SHA-256 and `packDigest`. V4 packs have no `stateRoot`.

Add this to the workspace `.gitignore`:

```gitignore
.knolo/
```

## CLI

```bash
npx knolo-code build --root .
npx knolo-code structure --root . routes.ts
npx knolo-code query --root . --top-k 5 addRouteHandler
npx knolo-code expand --root . 'chunk/routes.ts#L10-L12/function/addRouteHandler'
```

## Function-calling sketch

```json
{
  "name": "code_image_query",
  "arguments": {
    "query": "addRouteHandler",
    "topK": 5,
    "path": "routes.ts",
    "type": "function"
  }
}
```

Call `code_image_structure` first. Call `code_image_expand` only for an id you need in full.

## Fixture savings

`examples/sample` is four TypeScript files: `types.ts`, `store.ts`, `routes.ts`, and `handler.ts`. The package test builds that tree, reads the structure of `routes.ts`, and queries `addRouteHandler`.

On the checked fixture, `code-image-tokens-v1` counts 31 tokens for the `routes.ts` skeleton and 275 for the file, which is 11.3%. A structure lookup plus `code_image_query` for `addRouteHandler` returns text that is 86.5% smaller than the four source files combined. The test prints that savings number and keeps the floor at 60%. A flipped image byte fails with `CODE_PIN_MISMATCH` and returns no chunk text.

The published tarball `code-0.1.0.tgz` (shasum `1d567732217cc871381156f786a3755a3d63e005`) produced the same two ratios on 2026-11-02: 31 of 275 tokens, and 1,166 returned bytes against 8,612 source bytes. That run is recorded in [the code image doc](../../docs/code/README.md).

The chunkers are `typescript-sourcefile/<typescript version>`, `python-scan-v1`, `rust-scan-v1`, `go-scan-v1`, `java-scan-v1`, and `csharp-scan-v1`. The scanner reads `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.py`, `.rs`, `.go`, `.java`, and `.cs`. JavaScript and TypeScript use the TypeScript parser. Structure signatures keep class headers, member signatures, and function signatures, and they drop implementation bodies. Python keeps `class` and `def` blocks, including decorator lines directly above the header. A blank line inside a class does not end the class.

In Rust, structs, enums, unions, traits, and `impl` blocks are `class` chunks. An `impl` block has the name of its type. A function in a trait or an `impl` block is a `method`. A `pub` constant, static, or type alias is an `export`. A `macro_rules!` macro is a `function`. A chunk starts at its doc comment and attributes, and the structure leaves both out. Items inside other macro calls, such as `cfg_if! { .. }`, are found too. A `target` directory that Cargo tagged as build output is skipped.

In Go, only package-level declarations are chunks. A defined type is a `class`, and a function with a receiver is a `method`. An exported alias is an `export`, and so is a `const` or `var` declaration with an exported name. A group in parentheses stays one chunk with the first exported name. A chunk starts at its doc comment. A `vendor` directory with a `modules.txt` is skipped.

In Java, classes, interfaces, enums, records, and annotation types are `class` chunks, also the nested ones. Their methods and constructors are `method` chunks. Classes inside a method body belong to the method. A chunk starts at its `/** .. */` or `///` comment and its annotations. The structure keeps the annotations and the fields.

In C#, classes, structs, interfaces, enums, records, and delegates are `class` chunks, also the nested ones. Methods, constructors, and operators are `method` chunks, and so are properties, indexers, and events with code in them. An automatic property such as `int Id { get; set; }` is in the structure of its type, like a field. A local function of a file with top-level statements is a `function`. A chunk starts at its `///` comment and its attributes. The branches of an `#if` all stay when they hold whole declarations. Of two heads for one declaration only the first is read. An `obj` directory with a `project.assets.json` is skipped.

One file that cannot be indexed does not stop the build. A file over 256 KiB, a file with more than 200 chunks, and a file that is not UTF-8 are left out. `code_image_build` and `code_image_status` return `skippedCount` and `skipped`, a list of `{ path, error }`. The build fails when no file is left, when a symlink points outside the root, and when the workspace has more than 10,000 chunks. For a larger workspace, set `root` to a subdirectory.
