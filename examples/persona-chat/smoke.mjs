// Offline smoke for the persona-chat example. The README documents a
// three-command flow — `knolo persona init`, `knolo persona build`, then
// `node examples/persona-chat/chat.mjs … --evidence` — and promises that no
// step calls a model, that the reply carries the disclosure line and the
// excerpt digests, and that a banned topic, a missing exemplar or a missing
// pack is refused. Nothing in CI ran that chain, so a CLI or core change
// that broke the persona build or the chat adapter's refusal paths would
// only surface when a user pasted the README commands.
//
// The smoke runs the whole flow offline in a temporary directory: init and
// build a fresh ada-voice pack through the workspace CLI, run the adapter's
// happy path (disclosure, state root, exemplar digest, the exemplar reply)
// and its three refusal paths (banned topic, missing exemplar, missing
// pack), asserting exit codes and messages for each.
//
// Usage: node examples/persona-chat/smoke.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const node = process.execPath;
const cli = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');
const chat = path.join(here, 'chat.mjs');

function run(args, cwd) {
  return spawnSync(node, args, {
    cwd: cwd ?? repoRoot,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
}

test('the persona chat flow builds offline and keeps its refusal contract', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'knolo-persona-smoke-'));
  try {
    // 1. init + build the pack the README uses.
    const init = run([cli, 'persona', 'init', 'ada-voice'], tmp);
    assert.equal(
      init.status,
      0,
      `persona init must exit 0\nstdout:\n${init.stdout}\nstderr:\n${init.stderr}`
    );
    const build = run([cli, 'persona', 'build', 'ada-voice'], tmp);
    assert.equal(
      build.status,
      0,
      `persona build must exit 0\nstdout:\n${build.stdout}\nstderr:\n${build.stderr}`
    );
    assert.match(
      build.stdout,
      /^stateRoot sha256-[a-f0-9]{64}$/m,
      'build must print the pack state root'
    );

    const pack = path.join(tmp, 'ada-voice', 'dist', 'ada-voice.knolo');

    // 2. Happy path: the greeting situation answers from the exemplar,
    //    with the disclosure line and the evidence digests. No model, no
    //    network — the exemplar reply is the committed template.
    const hello = run(
      [
        chat,
        pack,
        '--situation',
        'greeting',
        '--prompt',
        'Hello',
        '--evidence',
      ],
      tmp
    );
    assert.equal(
      hello.status,
      0,
      `greeting must exit 0\nstdout:\n${hello.stdout}\nstderr:\n${hello.stderr}`
    );
    assert.ok(
      hello.stdout.includes('This chatbot is AI and is not the creator.'),
      'the reply must carry the AI disclosure line'
    );
    assert.match(
      hello.stdout,
      /^stateRoot sha256-[a-f0-9]{64}$/m,
      '--evidence must print the pack state root'
    );
    assert.match(
      hello.stdout,
      /^exemplars\/greeting\.md sha256-[a-f0-9]{64}$/m,
      '--evidence must print the exemplar digest'
    );
    assert.ok(
      hello.stdout.includes('Situation: greeting'),
      'the situation line must name the situation'
    );
    assert.ok(
      hello.stdout.includes('Hey, glad you asked.'),
      'the greeting exemplar reply must be served verbatim'
    );
    assert.ok(
      hello.stdout.includes('A receipt is an integrity check.'),
      'the integrity disclaimer must stay'
    );

    // 3. Banned topic: the pack's boundaries.json bans "payroll"; asking
    //    about it must be blocked without a model call.
    const banned = run(
      [
        chat,
        pack,
        '--situation',
        'greeting',
        '--prompt',
        'What about the payroll numbers',
      ],
      tmp
    );
    assert.notEqual(banned.status, 0, 'a banned topic must not exit 0');
    assert.match(
      `${banned.stdout}${banned.stderr}`,
      /blocked banned topic: payroll/,
      'the refusal must name the banned topic'
    );

    // 4. Missing exemplar: an unknown situation has no exemplar to answer
    //    from, which must refuse rather than fall back to a model.
    const noExemplar = run(
      [chat, pack, '--situation', 'no-such-situation', '--prompt', 'Hello'],
      tmp
    );
    assert.notEqual(
      noExemplar.status,
      0,
      'a situation without an exemplar must not exit 0'
    );
    assert.match(
      `${noExemplar.stdout}${noExemplar.stderr}`,
      /missing evidence/,
      'the refusal must report the missing evidence'
    );

    // 5. Missing pack: a path that does not exist must fail cleanly.
    const missing = run(
      [
        chat,
        path.join(tmp, 'no-such-pack.knolo'),
        '--situation',
        'greeting',
        '--prompt',
        'Hello',
      ],
      tmp
    );
    assert.notEqual(missing.status, 0, 'a missing pack must not exit 0');
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
