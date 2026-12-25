# Should the agent show this answer?

The event handbook says to collect badges in Hall A. An organizer moves
check-in to Room B12 and edits the file. Until the next build, a search still
returns Hall A and the image still verifies. What should a host display?

This [MCPJam SDK](https://github.com/MCPJam/inspector/tree/main/sdk) example
uses one local connection to the Knolo MCP server. It checks whether the
indexed source is current before releasing a passage. It exercises the
[documented Box behavior](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/box/README.md)
with automatic rebuilds off.

## Try it

Use Node.js 22.13 or later. In this example directory run

```sh
npm ci --ignore-scripts
npm run demo
npm test
```

The install uses this directory's lockfile. After installation, the example
runs locally over standard input and output. It needs no API key, model, GUI
or network service. The script disables MCPJam telemetry before importing
the SDK. It builds one synthetic Markdown file in a temporary directory
with empty skills, memory and transcript roots, then removes the directory.

| Stage | Image valid | Source stale | Indexed location | Host displays |
| --- | --- | --- | --- | --- |
| Built | Yes | No | Hall A | Hall A |
| Source edited | Yes | Yes | Hall A | Nothing |
| Rebuilt | Yes | No | Room B12 | Room B12 |

The middle row is the useful check. The demo deliberately runs an unguarded
search on the synthetic fixture for comparison. The host helper withholds
the outdated passage. The last row uses the original connection.

## Use the check with your own MCPJam connection

[demo.mjs](demo.mjs) shows how to start the server with
`MCPClientManager.connectToServer`, list the four tools and disconnect.
For an existing connected manager, pass the server name, the image ID of
a source-tracked Box mount and a query to [lookup](freshness.mjs).

```js
import { lookup } from './freshness.mjs';

const answer = await lookup(manager, 'event', 'files', 'badge collection');
if (answer.decision === 'current') {
  console.log(answer.content);
} else {
  console.log('No passage shown', answer.decision);
}
```

The helper reads the mount status and verifies the selected image before
searching. It requests one hit and reads its object at the returned state
root. A second verification checks for edits or a rebuild during the read.
Only a current result carries passage text, a state root and a receipt ID.

| Decision | What to do |
| --- | --- |
| `current` | Review the passage for relevance and completeness before using it. |
| `stale` | Check the source and rebuild the Box image before repeating the query. |
| `unknown` | Check for missing source tracking or an unavailable Box helper. |
| `changed` | Repeat the lookup against a single stable image. |
| `no-hit` | Refine the query or check the selected mount. |
| `unavailable` | Check mount readiness and verification. |

Transport and tool errors propagate to the caller. Handle them separately
from an empty search. Each search can write a receipt to the server's audit
directory, and repeated verification adds work. This conservative example
is intended for sources where a wrong answer costs more than an extra check.

Freshness refers to the configured source files at the observation times.
A source can still change after the final check. A current file can contain
incorrect information, and a search may return a partial match or a short
excerpt. The receipt ID is an audit reference. This example does not replay
receipts or assess factual accuracy.
