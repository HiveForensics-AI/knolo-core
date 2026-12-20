# Llama Stack

Llama Stack can use Knolo through its Model Context Protocol toolgroup provider.
The example bridges the published stdio-only `@knolo/mcp@0.2.5` server to an
HTTP/SSE endpoint with Supergateway, then registers that endpoint with Llama
Stack. The bridge is not part of Knolo and does not make the Knolo process
listen on a network port.

Keep the bridge on loopback when the stack is on the same machine. Do not
expose the sample endpoint without an authenticated TLS boundary. The
example does not send model credentials to Knolo; the Llama Stack host owns
inference and agent execution.

See the runnable [Llama Stack example](../../examples/llama-stack/README.md)
for the bridge command, registration script, agent turn, and model-free SSE
smoke. The smoke checks tool discovery and one fixture search without calling
a model.

The four default tools are `knolo_search`, `knolo_get`, `knolo_verify`,
and `knolo_status`. A mount with a configured KAR graph can expose
additional graph tools. Tool arguments cannot change the mounted image,
policy, or caller identity.

A query writes an `openclaw-knolo-query-v1` receipt before returning hits.
A receipt is an integrity check; it does not prove that a retrieved claim is
true. Verification checks the image and policy pins. It does not judge the
truth of the content.
