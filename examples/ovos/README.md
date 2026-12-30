# Which branch? An OpenVoiceOS pickup skill

> Where can I collect my projector?\
> Which branch, Grove or Harbor?\
> The second one.\
> For the projector at Harbor, go to the gallery.

Both branches lend projectors. The first search hit might send the borrower to the wrong one.

## Run the conversation

From the repository root, use Node 22, npm and Python 3.12. After setup, the tests run offline with text instead of audio.

```sh
npm ci --ignore-scripts
npm run build --workspace @knolo/box
npm run build --workspace @knolo/mcp
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install ./examples/ovos
python -I examples/ovos/test_skill.py
python -I examples/ovos/smoke.py
```

[smoke.py](smoke.py) builds a temporary Box image and loads the installed `knolo.pickup` plugin. Padacioso parses the questions. The test sends the resulting intents over the OVOS in-memory bus. The skill calls `knolo-mcp` over stdio.

A asks for a projector. B asks for a loom and replies first. The script checks each answer against its session and search receipt. Then it moves the Harbor desk to the lobby and rebuilds the image while A is choosing. The skill asks A to start over before giving the new directions.

Expected last line: `Two sessions, three receipt matches and one rejected stale choice.`

## Use your own pickup cards

Keep one plain text file per card in a dedicated directory:

```text
Item: projector
Branch: Harbor
Desk: the gallery
```

Use this field order and start each value with a letter. The parser accepts ASCII letters, single spaces and hyphens, plus digits in items and desks. Limits: 32 characters per item, 24 per branch, 50 per desk. Branch names must be distinct. Avoid ordinals and commands like "repeat".

In the [Box config](../../docs/box/README.md), set `files.roots` to the card directory. Set `memory.roots`, `skills.roots` and `transcripts.roots` to `[]` as in [smoke.py](smoke.py). Rebuild after editing a card.

Install the skill in the OVOS skill service's Python environment. Set `KNOLO_MCP_CONFIG` to the absolute path of the generated `knolo-mcp.json`. Add the checkout's `node_modules/.bin` to the service's `PATH`. Use US English and a distinct OVOS session ID per conversation.

## What the second turn remembers

The skill calls `knolo_search` on the `files` image. One matching branch gets a direct answer. For two or three, it reads the names alphabetically. A fourth search hit or duplicate branch label stops the lookup.

You have 60 seconds to say a branch name, "first", "second", "third", "repeat" or "cancel". Unrelated requests pass through. If the leading transcript and an alternative name different branches, the skill asks again. A new pickup request replaces that session's previous one. The skill holds up to 32 pending sessions.

`knolo_get` reads the original object at the original state root. Each answer carries `imageId`, `objectId`, `stateRoot` and `receiptId` in the speak event's `meta.knolo`. The receipt identifies the search result. The lending office supplies the directions.

OpenAI Codex wrote the example, tests and guide.
