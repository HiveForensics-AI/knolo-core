# Same pickup code, different WorkBuddy projects

A customer arrives at 16:15 with code `PICKUP42`. Can they collect today? The
east desk closed at 16:00. The west desk stays open until 16:30. A third time,
19:00, belongs to `PICKUP420`. A search for the shorter code can surface both
rows, even with the longer code first.

This example creates two [WorkBuddy desktop projects](https://www.codebuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/MCP-Guide).
Each project has its own `.workbuddy/mcp.json`, one pinned Knolo image and a
separate receipt directory. All records are fictional. Nothing needs a model
or an account to run the smoke test.

## Run from the repository root

Use Node.js 20 or newer and npm. Install dependencies once.

```sh
npm ci
npm run build --workspace @knolo/core
npm run build --workspace @knolo/mcp
node examples/workbuddy/smoke.mjs
```

The [test](smoke.mjs) starts the actual stdio commands from both generated
project files in a temporary directory. It checks the active mount, image
verification, full records and saved receipts for five queries per desk. It
also tests a path with spaces and Chinese characters and an attempt to write
over an existing directory. It exercises the MCP protocol. WorkBuddy's UI and
model responses are separate manual checks.

## Try it in WorkBuddy

1. Run `node examples/workbuddy/prepare.mjs ../pickup-demo`. Pick a **new**
   directory with an existing parent. [The generator](prepare.mjs) prints the
   two project paths and refuses to replace an existing directory.
2. Inspect each project's `.workbuddy/mcp.json`. Its `mcpServers.knolo_pickup`
   entry names the current Node executable and passes the local MCP entry
   point, `--config` and a Knolo config as separate, absolute arguments.
   The Knolo config beside each image specifies the pins and audit directory.
   Keep the checkout and demo in place while using them.
3. Open **East 东仓** as the project in WorkBuddy. In **插件 → MCP 服务器 →
   配置 MCP**, check the **project** configuration. Review any prompt before
   enabling the local server. Leave the global `~/.workbuddy/mcp.json` alone.
4. Start a fresh chat with the prompt below. Open **West 西仓** as a separate
   project and repeat in a new chat. Opening the parent directory skips the
   project settings.

> 我 16:15 到店，凭 PICKUP42 今天还能提货吗？先用 knolo_status 确认当前仓库，再用 knolo_search 搜索编号，取最多 4 条。用每条结果的 imageId、stateRoot 和 objectId 调 knolo_get，核对第一个「·」前的完整编号。只有唯一匹配时才回答，给出仓库、截止时间和本次查询的 receiptId。查不到或有冲突时请明确说明，别猜。

In English, ask whether a 16:15 pickup is possible. Use `knolo_status` to
check the desk, search the code with a limit of four, then use `knolo_get`
on every hit with its returned image ID, state root and object ID. Compare
the complete first field before `·`. Give the desk, cutoff and query receipt
ID only for a unique match. Four results cover this four-row fixture.

| Code        | East 东仓           | West 西仓           |
| ----------- | ------------------- | ------------------- |
| `PICKUP42`  | Tomorrow (16:00)    | Today (16:30)       |
| `PICKUP420` | Today (19:00)       | Today (19:00)       |
| `PICKUP4`   | No exact code       | No exact code       |
| `PICKUP404` | Unknown             | Unknown             |
| `PICKUP88`  | Conflicting cutoffs | Conflicting cutoffs |

Compare the receipt ID with the matching JSON in `east/receipts/` or
`west/receipts/` under the demo root. The receipt records which candidates
the query returned. Checking the exact code and deciding on a cutoff is a
separate step. The local server uses stdio. The desktop host may send chat
and tool results to its configured model, so keep the demo data synthetic.

Close both projects when finished. The generated files stay under the new
directory. See the [Knolo MCP guide](../../packages/mcp/README.md) for
mounts, policies and receipt storage.
