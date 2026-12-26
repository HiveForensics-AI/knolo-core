import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.resolve(testDir, '../bin/knolo.mjs');
const coreDistUrl = pathToFileURL(
  path.resolve(testDir, '../../core/dist/index.js')
).href;

function runCli(args, cwd) {
  const res = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(
      `CLI failed (status=${res.status}):\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`
    );
  }
  return res.stdout;
}

test('direct mode embeds YAML agent files with column-0 comments and UTF-8 BOM', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-yaml-comments-'));
  try {
    writeFileSync(
      path.join(cwd, 'docs.json'),
      JSON.stringify([
        {
          id: 'refund-policy',
          namespace: 'support',
          text: 'Enterprise refunds are available within 30 days.',
        },
      ])
    );
    mkdirSync(path.join(cwd, 'agents'));

    // UTF-8 BOM + column-0 comments (top-level, mid-file, before list item)
    // while preserving literal # headings inside a | block scalar.
    const yamlContent = [
      '\uFEFF# Agent definition saved with UTF-8 BOM and column-0 comments',
      'id: support.bom',
      '# Version metadata',
      'version: 1',
      'name: Support BOM Agent',
      'description: Handles support questions with comments.',
      'systemPrompt:',
      '  format: markdown',
      '  template: |',
      '    # Support Heading',
      '    Answer clearly using pinned docs.',
      '# Retrieval settings',
      'retrievalDefaults:',
      '  namespace:',
      '# Comment before list item',
      '    - support',
      '  topK: 4',
      'toolPolicy:',
      '  mode: allow',
      '  tools:',
      '    - search_docs',
      '',
    ].join('\n');
    writeFileSync(
      path.join(cwd, 'agents', 'support-bom.yaml'),
      yamlContent,
      'utf8'
    );

    const output = runCli(
      ['docs.json', 'knowledge.knolo', '--agents', './agents'],
      cwd
    );
    assert.match(output, /wrote knowledge\.knolo/);

    const coreModule = await import(coreDistUrl);
    const pack = await coreModule.mountPack({
      src: Uint8Array.from(readFileSync(path.join(cwd, 'knowledge.knolo'))),
    });

    const yamlAgent = coreModule.getAgent(pack, 'support.bom');
    assert.equal(yamlAgent.name, 'Support BOM Agent');
    assert.equal(
      yamlAgent.systemPrompt.template,
      '# Support Heading\nAnswer clearly using pinned docs.\n'
    );
    assert.deepEqual(yamlAgent.retrievalDefaults, {
      namespace: ['support'],
      topK: 4,
    });
    assert.deepEqual(yamlAgent.toolPolicy, {
      mode: 'allow',
      tools: ['search_docs'],
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test('direct mode embeds JSON agent files saved with a UTF-8 BOM', async () => {
  const cwd = mkdtempSync(path.join(tmpdir(), 'knolo-cli-json-bom-'));
  try {
    writeFileSync(
      path.join(cwd, 'docs.json'),
      JSON.stringify([
        {
          id: 'billing-doc',
          namespace: 'support',
          text: 'Invoices are issued on the first of each month.',
        },
      ])
    );
    mkdirSync(path.join(cwd, 'agents'));

    const jsonAgent = {
      id: 'billing.bom',
      version: 1,
      name: 'Billing BOM Agent',
      description: 'Handles billing inquiries.',
      systemPrompt: {
        format: 'markdown',
        template: 'Answer billing questions.',
      },
      retrievalDefaults: {
        namespace: ['support'],
        topK: 3,
      },
      toolPolicy: {
        mode: 'allow',
        tools: ['search_docs'],
      },
    };
    writeFileSync(
      path.join(cwd, 'agents', 'billing-bom.json'),
      `\uFEFF${JSON.stringify(jsonAgent, null, 2)}\n`,
      'utf8'
    );

    const output = runCli(
      ['docs.json', 'knowledge.knolo', '--agents', './agents'],
      cwd
    );
    assert.match(output, /wrote knowledge\.knolo/);

    const coreModule = await import(coreDistUrl);
    const pack = await coreModule.mountPack({
      src: Uint8Array.from(readFileSync(path.join(cwd, 'knowledge.knolo'))),
    });

    const loadedJsonAgent = coreModule.getAgent(pack, 'billing.bom');
    assert.equal(loadedJsonAgent.name, 'Billing BOM Agent');
    assert.deepEqual(loadedJsonAgent.retrievalDefaults, {
      namespace: ['support'],
      topK: 3,
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
