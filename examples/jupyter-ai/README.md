# Jupyter AI workspace tools

Two teams ask the same question in chat. Which observations must stay together
in a validation split? Weather analysts hold out a station, while astronomers
hold out a telescope. Using the wrong grouping can put measurements from the
same instrument in both training and validation data.

This example gives each project its own pinned methods image. Both expose
the same server name, mount ID and query. Jupyter AI discovers settings from
the chat directory and passes the server to the agent over the Agent Client
Protocol (ACP). No IPython extension or notebook execution is involved.

## Run the smoke

Use Node 24, npm and a fresh Python 3.12 virtual environment. From the repository
root, run the following commands. Activation of the environment is assumed.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
python -m pip install -r examples/jupyter-ai/requirements.txt
python examples/jupyter-ai/smoke.py
```

After installation, the smoke runs locally without JupyterLab, a model, an
account or a network service. It uses synthetic chat paths and the settings
methods from Jupyter AI's `PersonaManager`. Its real `JaiAcpClient` starts sessions
with a small test agent over stdio. That agent runs the supplied MCP command,
lists tools and calls `knolo_search` with the query "validation split".

Expect weather to return station and astronomy to return telescope. For each,
the CLI exports the query receipt, verifies it against the project image and
checks the citation against both configured digests. Receipt IDs can vary.
A third chat with no settings receives no servers in this fixture. Replaying
the weather receipt against the astronomy image must fail with a pack digest
mismatch. Receipts establish retrieval integrity. They cannot establish
whether a research method is sound.

## Use the settings in Jupyter AI

After the builds above, create two example projects under a **new** directory.

```sh
node examples/jupyter-ai/prepare.mjs study-demo
```

Open either project, such as `study-demo/weather`, as a JupyterLab workspace
with Jupyter AI 3.3 and a trusted ACP agent that supports stdio MCP servers.
Review the generated `.jupyter/mcp_settings.json` before starting the workspace.
Restart JupyterLab after changing settings and create a new chat inside the
project. Ask the agent to call `knolo_search` on image methods with query
"validation split" and report the excerpt and receipt ID. Check which
instrument the answer names. The smoke covers the protocol handoff only.
A particular agent's tool selection and the browser UI are outside the test.

For another project, merge the generated knolo entry into the `mcp_servers`
array in its [Jupyter AI settings](https://jupyter-ai.readthedocs.io/en/stable/users/chat/tools.html).
Keep the absolute Node executable and built server paths. Point the argument
after `--config` at the project's own [pinned local configuration](../../packages/mcp/README.md).
Paths must exist where the agent runs. Recreate them after moving a project.
Keep local settings, audit files and machine paths out of version control.

Settings can launch commands and may be shared with multiple agents. Only
use trusted workspaces. Workspace selection does not enforce access control. Real installations can include additional built-in tools.
The synthetic examples use a deny-default policy with query and read access
to chunks for a single reader. Review what any connected agent may send to a
model before using real project data.
