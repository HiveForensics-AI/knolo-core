# n8n KAR branch

`kar-branch.json` is an n8n workflow that runs KAR Evaluate on a pinned
image and branches with an IF node on `{{ $json.ok }}`.

`ok` is true only when the evaluation status is `SATISFIED`. That means the
evidence requirements in the plan were met. It does not mean the claim is
proven. The IF node is named Requirements met. Its true branch is Met and
its false branch is Not met. The Knolo item also includes `status` and the full
`er_` receipt.

The workflow does not call a model. Mount, pin, caller, policy, and the KAR
graph pin are node parameters. Replace the placeholder paths before running
it, and replace the placeholder `plan` (`{"version":1}`) with the plan you
want to evaluate, serialized as JSON. An item field named `agentId` does not
change the caller.

`smoke.mjs` is an offline smoke test. It loads `kar-branch.json`, checks every
Knolo-node parameter in the workflow against the parameters `n8n-nodes-knolo`
actually declares, executes the workflow's own parameters against a temporary
pinned image with the placeholders replaced, and follows the IF condition to
Met for a satisfied plan and to Not met for an unsatisfied one. Run it with
`node examples/n8n/smoke.mjs` from a checkout where the workspace packages are
built; the root `npm test` runs it too.

Load the node from a checkout of `n8n-nodes-knolo` with
`N8N_CUSTOM_EXTENSIONS`. npm `n8n-nodes-knolo@0.1.0` does not include KAR,
status, or Cortex. npm `n8n-nodes-knolo@0.1.2` does. See [n8n](../../docs/integrations/n8n.md).
