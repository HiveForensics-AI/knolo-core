import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createKnowledgeImageV5 } from '@knolo/core';
import { BoxError } from '../dist/errors.js';
import { collectCorpora } from '../dist/sources.js';

const encoder = new TextEncoder();

test('collectCorpora refuses bundled skill images with uppercase, padded, or control-separated private scopes', async () => {
  const variants = ['Memory', 'TRANSCRIPTS', '  memory  ', 'mem\u0000ory'];

  for (const rawScope of variants) {
    const tmp = await mkdtemp(
      path.join(os.tmpdir(), 'knolo-box-private-scope-')
    );
    try {
      const skillsRoot = path.join(tmp, 'skills');
      const skillDir = path.join(skillsRoot, 'sample');
      await mkdir(skillDir, { recursive: true });
      await writeFile(
        path.join(skillDir, 'SKILL.md'),
        '# Sample Skill\n\nHelpful reference.\n',
        'utf8'
      );
      const bundled = createKnowledgeImageV5({
        actor: 'test',
        objects: [
          {
            kind: 'chunk',
            bytes: encoder.encode('Private note that must not leak.'),
            meta: { scope: rawScope },
          },
        ],
      });
      await writeFile(path.join(skillDir, 'knowledge.v5'), bundled.bytes);
      await writeFile(
        path.join(skillDir, 'policy.json'),
        JSON.stringify({ version: 1, default: 'allow', rules: [] }),
        'utf8'
      );

      await assert.rejects(
        () =>
          collectCorpora({
            output: path.join(tmp, 'out'),
            grokHome: tmp,
            agents: ['box'],
            scopes: {
              skills: { roots: [skillsRoot] },
              files: { roots: [] },
              memory: { roots: [] },
              transcripts: { roots: [] },
            },
          }),
        (error) =>
          error instanceof BoxError &&
          error.code === 'BOX_SECRET' &&
          /contains private scope (?:memory|transcripts)/u.test(error.message)
      );
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
});
