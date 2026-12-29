import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5 } from '@knolo/core';

const USAGE = 'Usage: node examples/glama/prepare.mjs';
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

export async function loadGlamaDocs(docsDir) {
  if (typeof docsDir !== 'string' || !docsDir.trim()) {
    throw new TypeError('docsDir must be a non-empty string.');
  }
  const entries = await readdir(docsDir, { withFileTypes: true });
  const names = [];
  for (const entry of entries) {
    if (!entry.name.endsWith('.md')) continue;
    if (entry.isFile()) {
      names.push(entry.name);
      continue;
    }
    if (entry.isSymbolicLink()) {
      try {
        if ((await stat(path.join(docsDir, entry.name))).isFile()) {
          names.push(entry.name);
        }
      } catch {
        continue;
      }
    }
  }
  names.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (names.length === 0) {
    throw new Error(`No markdown files found in ${docsDir}.`);
  }
  const encoder = new TextEncoder();
  const objects = [];
  for (const name of names) {
    const raw = await readFile(path.join(docsDir, name));
    const text = utf8Decoder.decode(raw);
    objects.push({
      kind: 'chunk',
      bytes: encoder.encode(text),
      meta: { namespace: 'support', source: name },
    });
  }
  return objects;
}

async function main() {
  if (process.argv.slice(2).length > 0) {
    throw new Error(USAGE);
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const docsDir = path.join(here, 'docs');
  const objects = await loadGlamaDocs(docsDir);

  const policy = {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: 'mcp:reader',
        kind: 'chunk',
      },
    ],
  };

  const image = createKnowledgeImageV5({ policy, objects });
  const sha256 = createHash('sha256').update(image.bytes).digest('hex');
  await writeFile(path.join(here, 'demo.v5'), image.bytes);
  await writeFile(
    path.join(here, 'policy.json'),
    `${JSON.stringify(policy, null, 2)}\n`
  );
  await writeFile(
    path.join(here, 'pins.json'),
    `${JSON.stringify({ sha256, stateRoot: image.stateRoot }, null, 2)}\n`
  );
  process.stdout.write(`${sha256}\n${image.stateRoot}\n`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
