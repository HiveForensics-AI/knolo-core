import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createCompositionRecord } from '../../core/dist/composition/index.js';
import { createKnowledgeImageV5 } from '../../core/dist/index.js';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

function runVerify(imagePath, cwd) {
  const result = spawnSync(
    process.execPath,
    [cliPath, 'research', 'verify', imagePath, '--json'],
    { cwd, encoding: 'utf8' }
  );
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function buildResearchImageWithTrace(traceBytes, compositionOverrideBytes) {
  const cited = createKnowledgeImageV5({
    actor: 'knolo-research',
    sequence: 1,
    objects: [
      {
        kind: 'chunk',
        bytes: Buffer.from('Valve check passed.\n'),
        meta: { source: 'notes.md' },
      },
    ],
  });
  const created = createCompositionRecord({
    host: { kind: 'none' },
    availability: 'digest',
    members: [
      {
        alias: 'cite',
        kind: 'v5-image',
        stateRoot: cited.stateRoot,
        objectRoot: cited.commit.objectRoot,
        commitDigest: cited.commitDigest,
        sha256: `sha256-${createHash('sha256').update(cited.bytes).digest('hex')}`,
      },
    ],
  });
  const traceRoot = `sha256-${'22'.repeat(32)}`;
  return createKnowledgeImageV5({
    actor: 'knolo-research',
    sequence: 1,
    objects: [
      {
        kind: 'metadata',
        bytes: Buffer.from('Valve check?'),
        meta: { role: 'research-pack', agent: 'reviewer' },
      },
      {
        kind: 'metadata',
        bytes:
          compositionOverrideBytes ??
          Buffer.from(JSON.stringify(created.record)),
        meta: {
          role: 'composition',
          compositionRoot: created.compositionRoot,
          citedStateRoot: cited.stateRoot,
          traceRoot,
        },
      },
      {
        kind: 'metadata',
        bytes: traceBytes,
        meta: {
          role: 'cortex-trace',
          traceRoot,
          citedStateRoot: cited.stateRoot,
        },
      },
    ],
  }).bytes;
}

test('research verify rejects null, non-object, and invalid UTF-8 stored JSON', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-research-verify-json-'));
  try {
    const nullTracePath = path.join(dir, 'null-trace.knolo');
    writeFileSync(
      nullTracePath,
      buildResearchImageWithTrace(Buffer.from('null'))
    );
    const nullRes = runVerify(nullTracePath, dir);
    assert.notEqual(nullRes.status, 0);
    assert.match(
      nullRes.stderr,
      /CORTEX_TRACE_INVALID: stored JSON must be a JSON object/
    );
    assert.doesNotMatch(nullRes.stderr, /TypeError/);

    const arrayTracePath = path.join(dir, 'array-trace.knolo');
    writeFileSync(
      arrayTracePath,
      buildResearchImageWithTrace(Buffer.from('[]'))
    );
    const arrayRes = runVerify(arrayTracePath, dir);
    assert.notEqual(arrayRes.status, 0);
    assert.match(
      arrayRes.stderr,
      /CORTEX_TRACE_INVALID: stored JSON must be a JSON object/
    );

    const invalidUtf8TracePath = path.join(dir, 'bad-utf8-trace.knolo');
    writeFileSync(
      invalidUtf8TracePath,
      buildResearchImageWithTrace(
        Buffer.concat([
          Buffer.from('{"question":"'),
          Buffer.from([0xff]),
          Buffer.from('"}'),
        ])
      )
    );
    const utf8TraceRes = runVerify(invalidUtf8TracePath, dir);
    assert.notEqual(utf8TraceRes.status, 0);
    assert.match(
      utf8TraceRes.stderr,
      /CORTEX_TRACE_INVALID: stored JSON is not valid UTF-8/
    );

    const invalidUtf8CompPath = path.join(dir, 'bad-utf8-comp.knolo');
    writeFileSync(
      invalidUtf8CompPath,
      buildResearchImageWithTrace(
        Buffer.from('{}'),
        Buffer.concat([
          Buffer.from('{"bad":"'),
          Buffer.from([0xff]),
          Buffer.from('"}'),
        ])
      )
    );
    const utf8CompRes = runVerify(invalidUtf8CompPath, dir);
    assert.notEqual(utf8CompRes.status, 0);
    assert.match(
      utf8CompRes.stderr,
      /COMPOSITION_INVALID: stored JSON is not valid UTF-8/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
