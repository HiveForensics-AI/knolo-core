// Two-pack compose-and-attest demo.
//
// Builds two small Apache-2.0 Knowledge Images (a refund-policy pack and a
// shipping-policy pack), builds a derived pack, cites BOTH upstream images
// with `knolo compose`, and attests the citation with `knolo attest`. The
// upstream state roots never change; `compositionRoot` is a third digest.
//
// Everything runs offline from this checkout. A newcomer can follow the same
// steps by hand with the commands in README.md.
//
// Usage: node examples/compose-packs/demo.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const boxBin = path.join(repoRoot, 'packages/box/bin/knolo-box.mjs');
const cliBin = path.join(repoRoot, 'packages/cli/bin/knolo.mjs');

function runBash(body, env) {
  return new Promise((resolve) => {
    const child = spawn('bash', ['--noprofile', '--norc', '-c', body], {
      cwd: repoRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('exit', (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}

function lastJson(stdout) {
  const matches = [];
  let start = -1;
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let index = 0; index < stdout.length; index += 1) {
    const char = stdout[index];
    if (inString) {
      if (escape) escape = false;
      else if (char === '\\') escape = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      if (depth === 0) start = index;
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        matches.push(stdout.slice(start, index + 1));
        start = -1;
      }
    }
  }
  if (matches.length === 0) throw new Error(stdout);
  return JSON.parse(matches[matches.length - 1]);
}

function fileHash(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

async function buildPack(work, name, home, skillText) {
  const env = {
    ...process.env,
    HOME: home,
    GROK_HOME: path.join(home, 'grok'),
  };
  for (const variable of [
    'KNOLO_BOX_SKILLS',
    'KNOLO_BOX_MANAGED_SKILLS',
    'KNOLO_BOX_MEMORY',
    'KNOLO_BOX_TRANSCRIPTS',
    'KNOLO_BOX_FILES',
    'KNOLO_BOX_AGENT_ID',
    'KNOLO_BOX_SESSION_ID',
    'KNOLO_BOX_AUTO_REBUILD',
    'KNOLO_HUB_URL',
    'KNOLO_MCP_CONFIG',
  ]) {
    delete env[variable];
  }
  await mkdir(path.join(home, `skills/${name}`), { recursive: true });
  await mkdir(path.join(home, 'grok'), { recursive: true });
  await writeFile(
    path.join(home, `skills/${name}/SKILL.md`),
    `<!-- Apache-2.0 -->\n${skillText}\n`,
    'utf8'
  );
  const init = await runBash(
    `node ${JSON.stringify(boxBin)} init --config ${JSON.stringify(
      path.join(home, 'box.config.json')
    )} --skills ${JSON.stringify(path.join(home, 'skills'))} --tolerant`,
    env
  );
  assert.equal(init.code, 0, `${init.stdout}\n${init.stderr}`);
  const build = await runBash(
    `node ${JSON.stringify(boxBin)} build --config ${JSON.stringify(
      path.join(home, 'box.config.json')
    )}`,
    env
  );
  assert.equal(build.code, 0, `${build.stdout}\n${build.stderr}`);
  const image = path.join(work, `${name}.v5`);
  const { copyFile } = await import('node:fs/promises');
  await copyFile(path.join(home, '.knolo/box/skills.v5'), image);
  const inspect = await runBash(
    `node ${JSON.stringify(cliBin)} inspect ${JSON.stringify(image)}`,
    env
  );
  assert.equal(inspect.code, 0, `${inspect.stdout}\n${inspect.stderr}`);
  const info = lastJson(inspect.stdout);
  assert.equal(info.format, 'v5-knowledge-image');
  assert.match(info.stateRoot, /^sha256-[a-f0-9]{64}$/);
  console.log(`built ${name}: ${info.stateRoot.slice(0, 19)}...`);
  return { image, stateRoot: info.stateRoot };
}

test('a derived pack can cite two upstream images without changing them', async () => {
  for (const relativePath of [
    'packages/core/dist/index.js',
    'packages/box/dist/cli.js',
  ]) {
    await readFile(path.join(repoRoot, relativePath));
  }

  const work = await mkdtemp(path.join(tmpdir(), 'knolo-compose-two-'));
  try {
    // Two small Apache-2.0 upstream packs.
    const refund = await buildPack(
      work,
      'refund',
      path.join(work, 'refund-home'),
      'The refund pack says annual refunds stay within thirty days.'
    );
    const shipping = await buildPack(
      work,
      'shipping',
      path.join(work, 'shipping-home'),
      'The shipping pack says local delivery arrives within three days.'
    );
    assert.notEqual(refund.stateRoot, shipping.stateRoot);

    // A derived pack with its own text, so its own stateRoot.
    const derived = await buildPack(
      work,
      'derived',
      path.join(work, 'derived-home'),
      'The derived pack adds a local note about the posted exception.'
    );
    assert.notEqual(derived.stateRoot, refund.stateRoot);
    assert.notEqual(derived.stateRoot, shipping.stateRoot);

    const refundHash = fileHash(refund.image);
    const shippingHash = fileHash(shipping.image);

    // members.json cites BOTH upstream images.
    await writeFile(
      path.join(work, 'members.json'),
      `${JSON.stringify(
        {
          format: 'composition-members-1',
          version: 1,
          members: [
            { alias: 'refund', kind: 'v5-image', path: refund.image },
            { alias: 'shipping', kind: 'v5-image', path: shipping.image },
          ],
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    const env = {
      ...process.env,
      HOME: work,
      GROK_HOME: path.join(work, 'grok'),
    };
    const create = await runBash(
      `node ${JSON.stringify(cliBin)} compose create \
        --members ${JSON.stringify(path.join(work, 'members.json'))} \
        --host ${JSON.stringify(derived.image)} \
        --out ${JSON.stringify(path.join(work, 'composition'))}`,
      env
    );
    assert.equal(create.code, 0, `${create.stdout}\n${create.stderr}`);

    const verify = await runBash(
      `node ${JSON.stringify(cliBin)} compose verify ${JSON.stringify(
        path.join(work, 'composition')
      )}`,
      env
    );
    assert.equal(verify.code, 0, `${verify.stdout}\n${verify.stderr}`);
    assert.match(verify.stdout, /VERIFIED/);

    const record = JSON.parse(
      readFileSync(path.join(work, 'composition/composition.json'), 'utf8')
    );
    assert.equal(record.host.stateRoot, derived.stateRoot);
    const refundMember = record.members.find((item) => item.alias === 'refund');
    const shippingMember = record.members.find(
      (item) => item.alias === 'shipping'
    );
    assert.equal(refundMember.stateRoot, refund.stateRoot);
    assert.equal(shippingMember.stateRoot, shipping.stateRoot);
    assert.match(record.compositionRoot, /^sha256-[a-f0-9]{64}$/);
    assert.notEqual(record.compositionRoot, refund.stateRoot);
    assert.notEqual(record.compositionRoot, shipping.stateRoot);
    assert.notEqual(record.compositionRoot, derived.stateRoot);
    console.log(`compositionRoot: ${record.compositionRoot.slice(0, 19)}...`);

    // Attest the citation.
    const attest = await runBash(
      `node ${JSON.stringify(cliBin)} attest create \
        --composition ${JSON.stringify(path.join(work, 'composition'))} \
        --subject composition \
        --statement cited \
        --out ${JSON.stringify(
          path.join(work, 'composition/attestation.json')
        )}`,
      env
    );
    assert.equal(attest.code, 0, `${attest.stdout}\n${attest.stderr}`);
    const attestVerify = await runBash(
      `node ${JSON.stringify(cliBin)} attest verify ${JSON.stringify(
        path.join(work, 'composition/attestation.json')
      )} --composition ${JSON.stringify(path.join(work, 'composition'))}`,
      env
    );
    assert.equal(
      attestVerify.code,
      0,
      `${attestVerify.stdout}\n${attestVerify.stderr}`
    );
    assert.match(attestVerify.stdout, /VERIFIED/);
    const attestation = JSON.parse(
      readFileSync(path.join(work, 'composition/attestation.json'), 'utf8')
    );
    assert.equal(attestation.statement, 'cited');
    assert.equal(attestation.compositionRoot, record.compositionRoot);
    console.log(`attestation: ${attestation.statement} (VERIFIED)`);

    // The upstream images never changed.
    assert.equal(fileHash(refund.image), refundHash);
    assert.equal(fileHash(shipping.image), shippingHash);
    console.log('upstream images unchanged: ok');
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
