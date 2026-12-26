import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';
import { evidenceSourceDigestV1 } from '../dist/index.js';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/evidence-gate.mjs'
);

test('evidence-gate CLI refuses live and dangling symlinks at --out', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-eg-symlink-'));
  try {
    const policy = {
      version: 1,
      default: 'deny',
      rules: [{ effect: 'allow', action: 'read', principal: 'support-agent' }],
    };
    const image = createKnowledgeImageV5({
      policy,
      objects: [
        {
          kind: 'chunk',
          bytes: new TextEncoder().encode(
            'Annual security review is required.'
          ),
          meta: {},
        },
      ],
    });
    const imagePath = path.join(dir, 'image.v5');
    const requestPath = path.join(dir, 'request.json');
    writeFileSync(imagePath, image.bytes);
    writeFileSync(
      requestPath,
      JSON.stringify({
        principal: 'support-agent',
        policy: {
          knowledge: policy,
          onConflict: 'contested',
          requireEvidenceFor: ['fact'],
        },
        claims: [
          {
            id: 'c1',
            text: 'Annual security review is required.',
            modality: 'fact',
            evidence: [
              {
                objectId: image.objects[0].id,
                sourceDigest: evidenceSourceDigestV1(
                  image,
                  image.objects[0].id
                ),
                start: 0,
                end: image.objects[0].bytes.length,
                relation: 'supports',
              },
            ],
          },
        ],
      }),
      'utf8'
    );

    for (const dangling of [true, false]) {
      const target = path.join(
        dir,
        dangling ? 'missing-target.json' : 'existing-target.json'
      );
      const link = path.join(
        dir,
        dangling ? 'dangling-out.json' : 'live-out.json'
      );
      if (!dangling) writeFileSync(target, 'SENTINEL\n', 'utf8');
      try {
        symlinkSync(target, link, 'file');
      } catch (error) {
        if (
          error?.code === 'EPERM' ||
          error?.code === 'EACCES' ||
          error?.code === 'ENOSYS'
        ) {
          t.skip('symlink privilege unavailable');
          return;
        }
        throw error;
      }

      const res = spawnSync(
        process.execPath,
        [
          cliPath,
          'check',
          '--image',
          imagePath,
          '--request',
          requestPath,
          '--out',
          link,
        ],
        { cwd: dir, encoding: 'utf8' }
      );
      assert.equal(
        res.status,
        1,
        `dangling=${dangling}: ${res.stdout} ${res.stderr}`
      );
      assert.match(res.stderr, /Refusing to write through symbolic link/);
      assert.equal(lstatSync(link).isSymbolicLink(), true);
      if (dangling) {
        assert.equal(existsSync(target), false);
      } else {
        assert.equal(readFileSync(target, 'utf8'), 'SENTINEL\n');
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
