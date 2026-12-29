# fast-agent

Can a second process verify a search after the MCP session is gone?
This example uses the [fast-agent](https://fast-agent.ai/mcp/client-servers/)
stdio client to read a refund policy, closes the connection, then replays
the query with the Knolo CLI. No model, API key, or running service is
needed.

## Run it

From the repository root, use Node.js 20 or newer and an active Python
3.12 virtual environment. Install the dependencies once and build the
local server. Skip the npm install step if the workspace is already set up.

```sh
npm ci --ignore-scripts --workspace=@knolo/core --workspace=@knolo/mcp --workspace=@knolo/tools --workspace=@knolo/cli
npm run build --workspace=@knolo/core
npm run build --workspace=@knolo/mcp
python -m pip install -r examples/fast-agent/requirements.txt
```

Run the smoke offline with one command.

```sh
python examples/fast-agent/smoke.py
```

## What to check

1. The [fixture builder](../google_adk_python/prepare-fixture.mjs) creates
   a V5 image, policy and audit directory under a temporary path with
   spaces. The script loads [fast-agent.yaml](fast-agent.yaml) using
   fast-agent's own settings loader and checks the arguments before launch.
2. The client checks the four tools on this mount, compares the image
   digest and state root with the pin, and searches for `enterprise refunds`.
   It matches the hit to the receipt and reads the chunk at that exact root.
   A second read with a different root must return `STATE_ROOT_MISMATCH`.
3. After disconnecting, the CLI exports the receipt, verifies it with
   `--pack` and produces a citation. The script hashes the exported file
   independently and checks the citation against both the file and the pin.

Success prints a JSON object with a `qr_` receipt ID, `record-and-replay`
integrity and a `knolo-verified-answer-v1` citation. The pack stays the
same across runs. Each run creates a fresh receipt and removes the
temporary files on exit. Save a bundle separately if another person needs
to replay it. The citation alone is insufficient.

See the [integration guide](../../docs/integrations/fast-agent.md) to
connect your own mount. This example uses the repository's
[Apache-2.0 license](../../LICENSE).
