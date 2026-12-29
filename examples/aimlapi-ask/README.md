# AI/ML API (`knolo ask` OpenAI-compatible example)

Optional quickstart showing how to point `knolo ask` at
[AI/ML API](https://aimlapi.com) using the existing
`KNOLO_MODEL_BASE_URL`, `KNOLO_MODEL_API_KEY`, and `KNOLO_MODEL` environment
variables.

No core files are modified, no keys are hardcoded, and **local Ollama
(`http://127.0.0.1:11434/v1`) remains the default** whenever
`KNOLO_MODEL_BASE_URL` is unset.

## Usage

Copy `.env.example` or export the variables in your shell:

```bash
export KNOLO_MODEL_BASE_URL="https://api.aimlapi.com/v1"
export KNOLO_MODEL_API_KEY="<your-aimlapi-api-key>"
export KNOLO_MODEL="openai/gpt-4o-mini"

knolo ask "What is the refund window?" --all
```

`KNOLO_MODEL_API_KEY` is sent only to `KNOLO_MODEL_BASE_URL` and is never
forwarded to Knolo Hub.

## Smoke test (offline, no key required)

```bash
node examples/aimlapi-ask/smoke.mjs
```

The smoke test imports `runHubAsk` directly from
`packages/cli/bin/registry/ask.mjs` and verifies with mocked `fetch`:

1. `.env.example` points to `https://api.aimlapi.com/v1` and contains no real
   secret.
2. With `KNOLO_MODEL_BASE_URL` unset, `knolo ask` still defaults to local
   Ollama (`http://127.0.0.1:11434/v1/chat/completions`).
3. With `KNOLO_MODEL_BASE_URL=https://api.aimlapi.com/v1`, `knolo ask` sends
   the request to `https://api.aimlapi.com/v1/chat/completions`, keeps
   `KNOLO_MODEL_API_KEY` out of Hub request headers, and prints the verified
   SHA-256 citation.

## License

Apache License 2.0 (same as `HiveForensics-AI/knolo-core`).
