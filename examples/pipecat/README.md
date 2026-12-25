# pipecat

A [Pipecat](https://docs.pipecat.ai/) voice agent answers from a pinned Knolo V5 Knowledge Image through `@knolo/mcp@0.2.6`. The server is stdio only. The host owns the model. This example does not call one, and it does not read an API key.

A listener cannot see a citation, and a hash should not be read aloud. So this example splits each search result. The model reads the excerpt and speaks. The client receives the ids just before the answer, so a page can show which object the model was given while the voice speaks.

| `knolo_search`                 | The model reads                                       | The client receives                             |
| ------------------------------ | ----------------------------------------------------- | ----------------------------------------------- |
| finds a match                  | the excerpts, and `all`, `any`, or `partial` for each | `imageId`, `objectId`, `stateRoot`, `receiptId` |
| finds nothing                  | `"evidence": "none"`, `NO_MATCH`                      | nothing                                         |
| cannot write its receipt       | `"evidence": "none"`, `AUDIT_UNAVAILABLE`             | nothing                                         |
| finds a changed pin in session | `"evidence": "none"`, `IMAGE_INVALID`                 | nothing                                         |
| has a wrong pin at the start   | the MCP server exits, so the agent does not start     | nothing                                         |

A receipt is an integrity check. It does not mean a claim is proven. The message says which objects the model was given. It does not say that the spoken sentence follows from them.

## Use it in a pipeline

```python
from knolo_voice import KnoloEvidence, knolo_client, mcp_config_path

llm = OpenAILLMService(
    api_key=os.environ["OPENAI_API_KEY"],
    function_call_timeout_secs=10,
    settings=OpenAILLMService.Settings(extensions=[KnoloEvidence()]),
)
async with knolo_client(mcp_config_path()) as knolo:
    context = LLMContext(tools=await knolo.tools())
    user, assistant = LLMContextAggregatorPair(context)
    pipeline = Pipeline(
        [transport.input(), stt, user, llm, tts, transport.output(), assistant]
    )
    runner = WorkerRunner()
    await runner.add_workers(PipelineWorker(pipeline))
    await runner.run()
```

The pipeline is the usual one. The transport, the speech services, and the model are yours.

Keep the `async with`. Pipecat closes the MCP connection by itself only after the model has run once. Without the block, a caller who hangs up before that leaves the server running. `function_call_timeout_secs` has no limit by default, and a stuck search would leave the caller in silence.

A client with a Pipecat SDK gets the message in `onServerMessage`:

```json
{
  "type": "knolo-evidence",
  "citations": [
    {
      "imageId": "support-policy",
      "objectId": "sha256-5f7292b33ab6b0649b686cc61f9e206fac57ef55377192d985564c52c46a57fb",
      "stateRoot": "sha256-b3b2aecdb4d6ac2fe9287d4a6a0ce2f36545cab0f588386f9bbdc284074c1cec",
      "receiptId": "qr_4939e03372444e6b88dc8548"
    }
  ]
}
```

The excerpt is not in the message. Add `excerpt` to `CITATION_FIELDS` if your client may see the source text.

## What each side does

Pipecat does the work: `MCPClient` starts `knolo-mcp`, lists its tools, and calls them. The LLM service runs the function call. The RTVI observer carries server messages to the client.

[`knolo_voice.py`](knolo_voice.py) adds three things:

- `knolo_client` offers the model only `knolo_search` with only `query`.
- `read_search` is the tool output filter. It keeps the ids away from the model. `MCPClient` does not pass on the MCP `isError` flag, so the filter also turns a refusal or an incomplete reply into a no-evidence result.
- `KnoloEvidence` is an LLM extension. It adds the spoken-answer instructions and sends the ids before the first text of the answer. A processor placed after the LLM is too late, because Pipecat reports the answer text to the client when the LLM pushes it.

Two searches before one answer arrive in one message. If the caller interrupts before the answer starts, no message is sent.

## Limits

- The example covers a pipeline of speech-to-text, LLM, and text-to-speech. It is not tested with speech-to-speech services. Those send audio apart from its text, so the message may arrive after the voice starts.
- An answer that reuses an excerpt from an earlier turn sends no new message.
- A search that finds nothing still writes a receipt in the audit directory. Its id is not sent.
- If the MCP server dies, the model reads Pipecat's error text and the client receives nothing. The next search starts the server again, which checks the pin again.
- Search keeps each remaining term as a whole word. Unquoted stopwords and terms shorter than 3 characters are dropped.
- Pipecat logs tool replies at its default `DEBUG` level. Raise the level when the image is private.

## Run the offline smoke

From the repository root, with `@knolo/core` and `@knolo/mcp` already built. Python 3.11 or newer:

```bash
python -m pip install -r examples/pipecat/requirements.txt
config="$(node examples/google_adk_python/prepare-fixture.mjs)"
export KNOLO_MCP_CONFIG="$config"
export KNOLO_MCP_COMMAND=node
export KNOLO_MCP_ARGS="[\"$(pwd)/packages/mcp/bin/knolo-mcp.mjs\"]"
python examples/pipecat/smoke.py
```

`prepare-fixture.mjs` writes a two-chunk image, a deny-default policy, and `knolo-mcp.json` under a temporary directory. Omit `KNOLO_MCP_COMMAND` and `KNOLO_MCP_ARGS` to start the published server instead.

The smoke runs a Pipecat pipeline with a scripted LLM service and a silent voice. The function call, the context, the RTVI messages, and the MCP server are the real ones. It does not call a model, use an audio device, or open a port. It checks every row of the table above, that the message comes before the answer text and its audio, that the ids match the receipt on disk, and that the smoke and every MCP server exit.

The last line names the receipt. Export it and check it against the image, `support.v5` next to the config file:

```bash
node packages/cli/bin/knolo.mjs receipt export qr_... --config "$config" --out /tmp/evidence.receipt.json
node packages/cli/bin/knolo.mjs receipt verify /tmp/evidence.receipt.json --pack /path/to/support.v5
```

The integration page is [docs/integrations/pipecat.md](../../docs/integrations/pipecat.md). Server config is in the [`@knolo/mcp` README](../../packages/mcp/README.md).

---

## License

Apache-2.0
