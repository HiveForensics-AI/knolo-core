# RubyLLM

An agent finds a refund policy. A reviewer wants to see exactly what it read,
even after the process has stopped. This example runs a query with a
[RubyLLM tool](https://rubyllm.com/tools/), saves the byte range and image
version, then opens it again in a fresh stdio session.

## Run the smoke test

Use Ruby 3.3 with Bundler and Node.js 22. From the repository root, install
dependencies and build the local server. Skip the npm steps if the core and
MCP packages are already built.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
export BUNDLE_GEMFILE="$PWD/examples/ruby_llm/Gemfile"
bundle install
```

The remaining steps run locally. No Ollama process, model download or API key
is required. The smoke registers a tool on a chat but never calls a model.

```sh
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
bundle exec ruby examples/ruby_llm/smoke.rb
```

The [shared fixture](../google_adk_python/prepare-fixture.mjs) creates two
support passages, a default-deny policy, a pinned image and an audit
directory. Use the fixture for the smoke test. It checks the expected
passage, a miss, a second read, a stale or missing root, a wrong image and
an unusable audit directory. It leaves the original config alone.

On success, the last stdout line is JSON. Expect `verified`, `reopened`,
`stale_root_rejected` and `audit_failure_rejected` to be true and a
`receipt_id` starting with `qr_`. The ID can change on each run.

To use the published server, set `KNOLO_MCP_SERVER` to the absolute path of
the installed `@knolo/mcp@0.2.5/bin/knolo-mcp.mjs` file. The default uses
the repository build. The command is passed to Node as an argument list.

See [the integration guide](../../docs/integrations/ruby-llm.md) for use
in a host and [the server README](../../packages/mcp/README.md) for mounts
and permissions.

## License

Apache-2.0
