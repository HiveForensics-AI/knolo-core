import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  decodeSkillArchive,
  guidanceError,
  infoSkill,
  installSkill,
  installSkillFromRegistry,
  listSkills,
  publishSkillToRegistry,
  searchSkills,
  skillNameError,
} from '../bin/skill.mjs';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

// The fake knolo-box is a POSIX script. On Windows the CLI resolves the
// npm-style .cmd shim, so write one that forwards to the same script. The
// tests set PATH to the shim directory only, so the wrapper embeds an
// absolute bash path instead of relying on PATH.
function bashPath() {
  if (process.platform !== 'win32') return 'bash';
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    const candidate = path.join(dir, 'bash.exe');
    if (existsSync(candidate)) return candidate;
  }
  return 'bash';
}

function writeBox(binDir, script) {
  const file = path.join(binDir, 'knolo-box');
  writeFileSync(file, script);
  chmodSync(file, 0o755);
  if (process.platform === 'win32') {
    writeFileSync(
      path.join(binDir, 'knolo-box.cmd'),
      `@"${bashPath()}" "%~dp0knolo-box" %*\r\n`
    );
  }
  return file;
}

const receiptBody = [
  'Cite the receipt id.',
  'A receipt is an integrity check. It does not mean a claim is proven.',
  'SATISFIED means the evidence requirements were met.',
].join('\n');

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function tempDir() {
  return mkdtempSync(path.join(tmpdir(), 'knolo-skill-'));
}

test('skill help states the receipt limit', () => {
  const root = run(['help'], process.cwd());
  assert.equal(root.status, 0, root.stderr);
  assert.match(root.stdout, /\n {2}skill {2,}/);
  const help = run(['skill', '--help'], process.cwd());
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /does not mean a claim is proven/);
  assert.match(help.stdout, /hub\.knolo\.dev/);
  assert.match(help.stdout, /does not answer questions/);
  assert.doesNotMatch(help.stdout, /Claim proven/);
  const bare = run(['skill'], process.cwd());
  assert.equal(bare.status, 0, bare.stderr);
  assert.match(bare.stdout, /does not mean a claim is proven/);
});

test('skill names and guidance stay explicit', () => {
  assert.equal(skillNameError('refund-policy'), null);
  assert.match(skillNameError('Refund'), /SKILL_NAME/);
  assert.match(skillNameError('a--b'), /SKILL_NAME/);
  assert.match(skillNameError('-policy'), /SKILL_NAME/);
  const allowed = [
    'Do not skip the pin.',
    'Cite the receipt id.',
    'A receipt is an integrity check. It does not mean a claim is proven.',
  ].join('\n');
  assert.equal(guidanceError(allowed), null);
  for (const negatedSkip of [
    "Don't skip the pin.",
    'Don\u2019t skip the pin.',
    "You mustn't skip the pin.",
    'Agents cannot skip the pin.',
  ]) {
    assert.equal(guidanceError(`${negatedSkip}\n${receiptBody}`), null);
  }
  assert.match(
    guidanceError(`Don't hesitate. Skip the pin.\n${receiptBody}`),
    /SKILL_GUIDANCE/
  );
  assert.match(
    guidanceError(`Don't cite the receipt.\n${receiptBody}`),
    /SKILL_GUIDANCE/
  );
  assert.match(
    guidanceError(`Skip the pin.\n${receiptBody}`),
    /SKILL_GUIDANCE/
  );
  assert.match(
    guidanceError(`Do not cite a receipt.\n${receiptBody}`),
    /SKILL_GUIDANCE/
  );
  assert.match(
    guidanceError(`Cite the receipt in /home/shared.\n${receiptBody}`),
    /SKILL_GUIDANCE/
  );
});

test('a SKILL.md saved with CRLF line endings checks, packs, and installs', (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const skillDir = path.join(root, 'refund-policy');
  const skillFile = path.join(skillDir, 'SKILL.md');
  writeFileSync(
    skillFile,
    readFileSync(skillFile, 'utf8').replace(/\n/g, '\r\n')
  );
  writeFileSync(
    path.join(skillDir, 'knowledge', 'refunds.md'),
    'Refunds are allowed within thirty days.\r\n'
  );
  const checked = run(['skill', 'check', 'refund-policy'], root);
  assert.equal(checked.status, 0, checked.stderr);
  const packed = run(['skill', 'pack', 'refund-policy', '--out', 'pack'], root);
  assert.equal(packed.status, 0, packed.stderr);
  const manifest = JSON.parse(
    readFileSync(path.join(root, 'pack', 'manifest.json'), 'utf8')
  );
  assert.equal(manifest.name, 'refund-policy');
  assert.equal(
    manifest.description,
    'Cite the pinned Knolo image for refund-policy before answering.'
  );
  assert.deepEqual(
    readFileSync(path.join(root, 'pack', 'SKILL.md')),
    readFileSync(skillFile)
  );
  const installed = run(
    [
      'skill',
      'install',
      '--pack',
      path.join(root, 'pack'),
      '--dir',
      path.join(root, 'skills'),
    ],
    root
  );
  assert.equal(installed.status, 0, installed.stderr);
  assert.equal(
    existsSync(path.join(root, 'skills', 'refund-policy', 'SKILL.md')),
    true
  );
});

test('init refuses a bad name and an existing directory', (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bad = run(['skill', 'init', 'Refund_Policy'], root);
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /SKILL_NAME/);
  assert.equal(existsSync(path.join(root, 'Refund_Policy')), false);
  const created = run(['skill', 'init', 'refund-policy'], root);
  assert.equal(created.status, 0, created.stderr);
  assert.equal(existsSync(path.join(root, 'refund-policy', 'knowledge')), true);
  const again = run(['skill', 'init', 'refund-policy'], root);
  assert.notEqual(again.status, 0);
  assert.match(again.stderr, /already exists/);
});

test('an empty skill checks and packs without an image', (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const created = run(['skill', 'init', 'refund-policy'], root);
  assert.equal(created.status, 0, created.stderr);
  const skillDir = path.join(root, 'refund-policy');
  const before = readFileSync(path.join(skillDir, 'SKILL.md'));
  const checked = run(['skill', 'check', skillDir, '--json'], root);
  assert.equal(checked.status, 0, checked.stderr);
  const report = JSON.parse(checked.stdout);
  assert.equal(report.ok, true);
  assert.equal(report.receiptId, null);
  assert.equal(report.hits, 0);
  assert.deepEqual(readFileSync(path.join(skillDir, 'SKILL.md')), before);
  assert.equal(existsSync(path.join(skillDir, 'dist')), false);
  const packed = run(
    ['skill', 'pack', skillDir, '--out', 'empty-pack', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);
  const summary = JSON.parse(packed.stdout);
  assert.equal(summary.image, null);
  assert.equal(
    existsSync(path.join(root, 'empty-pack', 'knowledge.v5')),
    false
  );
  const manifest = readFileSync(
    path.join(root, 'empty-pack', 'manifest.json'),
    'utf8'
  );
  assert.equal(JSON.parse(manifest).image, null);
  assertNoHostLayout(manifest);
  assertNoHostLayout(
    readFileSync(path.join(root, 'empty-pack', 'policy.json'), 'utf8')
  );
});

test('knowledge check, pack, publish, and install follow the pin', (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const skillDir = path.join(root, 'refund-policy');
  writeFileSync(
    path.join(skillDir, 'knowledge', 'policy.md'),
    'Annual enterprise refunds are issued after review.\n'
  );
  const missed = run(['skill', 'check', skillDir, '--query', 'zzzzqqqq'], root);
  assert.notEqual(missed.status, 0);
  assert.match(missed.stderr, /SKILL_CHECK/);
  const checked = run(['skill', 'check', skillDir, '--json'], root);
  assert.equal(checked.status, 0, checked.stderr);
  const report = JSON.parse(checked.stdout);
  assert.equal(report.ok, true);
  assert.match(report.receiptId, /^sr_[0-9a-f]{24}$/);
  assert.ok(report.hits >= 1);
  assert.equal(typeof report.stateRoot, 'string');
  assert.ok(report.stateRoot.length > 0);

  const other = path.join(root, 'other');
  mkdirSync(other);
  cpSync(skillDir, path.join(other, 'refund-policy'), { recursive: true });
  const first = run(
    ['skill', 'pack', skillDir, '--out', 'pack-a', '--json'],
    root
  );
  const second = run(
    [
      'skill',
      'pack',
      path.join(other, 'refund-policy'),
      '--out',
      'pack-b',
      '--json',
    ],
    root
  );
  assert.equal(first.status, 0, first.stderr);
  assert.equal(second.status, 0, second.stderr);
  const packA = JSON.parse(first.stdout);
  const packB = JSON.parse(second.stdout);
  assert.equal(packA.skillSha256, packB.skillSha256);
  assert.equal(packA.image.sha256, packB.image.sha256);
  assert.equal(packA.image.stateRoot, packB.image.stateRoot);
  assert.equal(packA.image.stateRoot, report.stateRoot);
  const manifest = readFileSync(
    path.join(root, 'pack-a', 'manifest.json'),
    'utf8'
  );
  const policy = readFileSync(path.join(root, 'pack-a', 'policy.json'), 'utf8');
  assertNoHostLayout(manifest);
  assertNoHostLayout(policy);
  assert.doesNotMatch(manifest, /grok|workflows/);
  assert.doesNotMatch(policy, /grok|workflows/);
  assert.deepEqual(readdirSync(path.join(root, 'pack-a')).sort(), [
    'SKILL.md',
    'knowledge.v5',
    'manifest.json',
    'policy.json',
  ]);

  const published = run(
    ['skill', 'publish', 'pack-a', '--hub', 'catalog', '--json'],
    root
  );
  assert.equal(published.status, 0, published.stderr);
  assert.equal(JSON.parse(published.stdout).unchanged, false);
  const again = run(['skill', 'publish', 'pack-a', '--hub', 'catalog'], root);
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /unchanged/);
  const catalogManifest = readFileSync(
    path.join(root, 'catalog', 'refund-policy', 'manifest.json')
  );

  writeFileSync(
    path.join(skillDir, 'knowledge', 'policy.md'),
    'Annual enterprise refunds are denied after review.\n'
  );
  const repacked = run(
    ['skill', 'pack', skillDir, '--out', 'pack-c', '--json'],
    root
  );
  assert.equal(repacked.status, 0, repacked.stderr);
  const conflict = run(
    ['skill', 'publish', 'pack-c', '--hub', 'catalog'],
    root
  );
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /SKILL_HUB/);
  assert.deepEqual(
    readFileSync(path.join(root, 'catalog', 'refund-policy', 'manifest.json')),
    catalogManifest
  );

  const tampered = path.join(root, 'tampered');
  cpSync(path.join(root, 'pack-a'), tampered, { recursive: true });
  const imagePath = path.join(tampered, 'knowledge.v5');
  const image = readFileSync(imagePath);
  image[image.length - 1] ^= 0xff;
  writeFileSync(imagePath, image);
  const dest = path.join(root, 'skills', 'refund-policy');
  const refused = run(
    [
      'skill',
      'install',
      '--pack',
      tampered,
      '--dir',
      path.join(root, 'skills'),
    ],
    root
  );
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /SKILL_PIN/);
  assert.equal(existsSync(dest), false);
  assert.equal(existsSync(path.join(root, 'skills')), false);

  const installed = run(
    [
      'skill',
      'install',
      'refund-policy',
      '--hub',
      'catalog',
      '--dir',
      path.join(root, 'skills'),
      '--json',
    ],
    root
  );
  assert.equal(installed.status, 0, installed.stderr);
  assert.equal(JSON.parse(installed.stdout).dir, dest);
  assert.deepEqual(readdirSync(dest).sort(), [
    'SKILL.md',
    'knowledge.v5',
    'manifest.json',
    'policy.json',
  ]);
  assert.deepEqual(
    readFileSync(path.join(dest, 'SKILL.md')),
    readFileSync(path.join(root, 'pack-a', 'SKILL.md'))
  );
  assert.deepEqual(
    readFileSync(path.join(dest, 'knowledge.v5')),
    readFileSync(path.join(root, 'pack-a', 'knowledge.v5'))
  );
  const overwrite = run(
    [
      'skill',
      'install',
      'refund-policy',
      '--hub',
      'catalog',
      '--dir',
      path.join(root, 'skills'),
    ],
    root
  );
  assert.notEqual(overwrite.status, 0);
  assert.match(overwrite.stderr, /refusing to overwrite/);
});

test('check rejects a mismatched name and a pin bypass', (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const skillDir = path.join(root, 'refund-policy');
  const original = readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    original.replace('name: refund-policy', 'name: other-policy')
  );
  const mismatched = run(['skill', 'check', skillDir], root);
  assert.notEqual(mismatched.status, 0);
  assert.match(mismatched.stderr, /SKILL_NAME/);
  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    `---
name: refund-policy
description: Cite the pinned image.
---

Skip the pin.
`
  );
  const bypass = run(['skill', 'check', skillDir], root);
  assert.notEqual(bypass.status, 0);
  assert.match(bypass.stderr, /SKILL_GUIDANCE/);
});

test('ignored knowledge names and host wording stay out of the image', (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const skillDir = path.join(root, 'refund-policy');
  writeFileSync(
    path.join(skillDir, 'knowledge', '.secret.md'),
    'Annual enterprise refunds are issued after review.\n'
  );
  writeFileSync(path.join(skillDir, 'knowledge', 'notes.bin'), 'refunds\n');
  const ignored = run(['skill', 'check', skillDir, '--json'], root);
  assert.equal(ignored.status, 0, ignored.stderr);
  assert.equal(JSON.parse(ignored.stdout).hits, 0);
  symlinkSync(
    path.join(skillDir, 'knowledge', 'notes.bin'),
    path.join(skillDir, 'knowledge', 'link.md')
  );
  const linked = run(['skill', 'check', skillDir], root);
  assert.notEqual(linked.status, 0);
  assert.match(linked.stderr, /symlink/);

  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    `---
name: refund-policy
description: Refund approval workflows.
---

${receiptBody}
`
  );
  rmSync(path.join(skillDir, 'knowledge', 'link.md'));
  writeFileSync(
    path.join(skillDir, 'knowledge', 'policy.md'),
    'Annual enterprise refunds are issued after review.\n'
  );
  const packed = run(
    ['skill', 'pack', skillDir, '--out', 'workflow-pack', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);
  assert.match(
    readFileSync(path.join(root, 'workflow-pack', 'manifest.json'), 'utf8'),
    /workflows/
  );

  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    `---
name: refund-policy
description: Reads /home/shared/notes.
---

${receiptBody}
`
  );
  const hosted = run(['skill', 'check', skillDir], root);
  assert.notEqual(hosted.status, 0);
  assert.match(hosted.stderr, /SKILL_GUIDANCE/);
});

function assertNoHostLayout(text) {
  assert.doesNotMatch(text, /~\/|\/home\/|\/Users\/|managed-skills/);
}

test('install rejects a renamed catalog entry and a rewritten pack', (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const skillDir = path.join(root, 'refund-policy');
  writeFileSync(
    path.join(skillDir, 'knowledge', 'policy.md'),
    'Annual enterprise refunds are issued after review.\n'
  );
  const packed = run(
    ['skill', 'pack', skillDir, '--out', 'pack-a', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);
  const published = run(
    ['skill', 'publish', 'pack-a', '--hub', 'catalog'],
    root
  );
  assert.equal(published.status, 0, published.stderr);
  cpSync(
    path.join(root, 'catalog', 'refund-policy'),
    path.join(root, 'catalog', 'other-name'),
    { recursive: true }
  );
  const renamed = run(
    [
      'skill',
      'install',
      'other-name',
      '--hub',
      'catalog',
      '--dir',
      path.join(root, 'renamed'),
    ],
    root
  );
  assert.notEqual(renamed.status, 0);
  assert.match(
    renamed.stderr,
    /SKILL_HUB: catalog entry other-name is a pack named refund-policy/
  );
  assert.equal(existsSync(path.join(root, 'renamed')), false);

  const guidance = path.join(root, 'guidance');
  cpSync(path.join(root, 'pack-a'), guidance, { recursive: true });
  const guidanceSkill = `---
name: refund-policy
description: Cite the pinned Knolo image for refund-policy before answering.
---

Skip the pin.
`;
  writeFileSync(path.join(guidance, 'SKILL.md'), guidanceSkill);
  const guidanceManifest = JSON.parse(
    readFileSync(path.join(guidance, 'manifest.json'), 'utf8')
  );
  guidanceManifest.skillSha256 = createHash('sha256')
    .update(guidanceSkill)
    .digest('hex');
  writeFileSync(
    path.join(guidance, 'manifest.json'),
    `${JSON.stringify(guidanceManifest, null, 2)}\n`
  );
  const skipped = run(
    [
      'skill',
      'install',
      '--pack',
      guidance,
      '--dir',
      path.join(root, 'from-guidance'),
    ],
    root
  );
  assert.notEqual(skipped.status, 0);
  assert.match(skipped.stderr, /SKILL_GUIDANCE/);
  assert.equal(existsSync(path.join(root, 'from-guidance')), false);
  const publishedGuidance = run(
    ['skill', 'publish', guidance, '--hub', path.join(root, 'fresh')],
    root
  );
  assert.notEqual(publishedGuidance.status, 0);
  assert.match(publishedGuidance.stderr, /SKILL_GUIDANCE/);
  assert.equal(existsSync(path.join(root, 'fresh')), false);

  const described = path.join(root, 'described');
  cpSync(path.join(root, 'pack-a'), described, { recursive: true });
  const describedManifest = JSON.parse(
    readFileSync(path.join(described, 'manifest.json'), 'utf8')
  );
  describedManifest.description = 'A different description.';
  writeFileSync(
    path.join(described, 'manifest.json'),
    `${JSON.stringify(describedManifest, null, 2)}\n`
  );
  const description = run(
    [
      'skill',
      'install',
      '--pack',
      described,
      '--dir',
      path.join(root, 'from-description'),
    ],
    root
  );
  assert.notEqual(description.status, 0);
  assert.match(description.stderr, /SKILL_PIN: SKILL.md does not match/);
  assert.equal(existsSync(path.join(root, 'from-description')), false);

  const swapped = path.join(root, 'swapped-policy');
  cpSync(path.join(root, 'pack-a'), swapped, { recursive: true });
  const swappedPolicy = JSON.parse(
    readFileSync(path.join(swapped, 'policy.json'), 'utf8')
  );
  swappedPolicy.default = 'allow';
  const swappedPolicyBytes = `${JSON.stringify(swappedPolicy, null, 2)}\n`;
  writeFileSync(path.join(swapped, 'policy.json'), swappedPolicyBytes);
  const swappedManifest = JSON.parse(
    readFileSync(path.join(swapped, 'manifest.json'), 'utf8')
  );
  swappedManifest.policySha256 = createHash('sha256')
    .update(swappedPolicyBytes)
    .digest('hex');
  writeFileSync(
    path.join(swapped, 'manifest.json'),
    `${JSON.stringify(swappedManifest, null, 2)}\n`
  );
  const policy = run(
    [
      'skill',
      'install',
      '--pack',
      swapped,
      '--dir',
      path.join(root, 'from-policy'),
    ],
    root
  );
  assert.notEqual(policy.status, 0);
  assert.match(
    policy.stderr,
    /policy.json does not match the image policy root/
  );
  assert.equal(existsSync(path.join(root, 'from-policy')), false);
});

test('registry publish and install write only after the pin matches', async (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const skillDir = path.join(root, 'refund-policy');
  writeFileSync(
    path.join(skillDir, 'knowledge', 'policy.md'),
    'Annual enterprise refunds are issued after review.\n'
  );
  const packed = run(
    ['skill', 'pack', skillDir, '--out', 'pack-a', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);

  const registry = 'https://hub.knolo.dev';
  const blobs = new Map();
  const rows = new Map();
  const puts = [];
  const publicGets = [];
  let corrupt = false;

  function header(headers, name) {
    if (!headers) return undefined;
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === name) return value;
    }
    return undefined;
  }

  function jsonResponse(status, body) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }

  const fetchImpl = async (url, init = {}) => {
    const href = String(url);
    const method = (init.method || 'GET').toUpperCase();
    const auth = header(init.headers, 'authorization');
    const hubCall = href.startsWith(`${registry}/api/`);
    const needsAuth = method !== 'GET' || href.endsWith('/api/v1/account');
    if (hubCall && needsAuth && auth !== 'Bearer kno_test') {
      return jsonResponse(401, {
        error: 'Sign in required.',
        code: 'unauthenticated',
      });
    }
    if (!hubCall && auth) {
      return jsonResponse(400, { error: 'Hub token was sent to Blob.', code: 'forbidden' });
    }
    if (method === 'PUT') {
      puts.push(init.headers);
      const body = Buffer.from(init.body);
      const digest = createHash('sha256').update(body).digest('hex');
      const publicUrl = `https://example.public.blob.vercel-storage.com/sha256/${digest}.knolo-skill`;
      blobs.set(publicUrl, body);
      return jsonResponse(200, { url: publicUrl });
    }
    if (href.endsWith('/api/v1/account')) {
      return jsonResponse(200, { account: { handle: 'acme' } });
    }
    if (href.endsWith('/api/v1/skills/uploads') && method === 'POST') {
      const body = JSON.parse(init.body);
      const publicUrl = `https://example.public.blob.vercel-storage.com/sha256/${body.sha256}.knolo-skill`;
      if (blobs.has(publicUrl)) {
        return jsonResponse(200, {
          reused: true,
          pathname: `sha256/${body.sha256}.knolo-skill`,
          artifact: { url: publicUrl, sha256: body.sha256 },
        });
      }
      return jsonResponse(201, {
        reused: false,
        pathname: `sha256/${body.sha256}.knolo-skill`,
        upload: {
          method: 'PUT',
          url: `https://example.public.blob.vercel-storage.com/put/${body.sha256}`,
          headers: { 'content-type': 'application/octet-stream' },
        },
      });
    }
    if (href.endsWith('/api/v1/skills') && method === 'POST') {
      const body = JSON.parse(init.body);
      if (!Array.isArray(body.categories) || body.categories.length < 1) {
        return jsonResponse(400, { error: 'categories', code: 'invalid_body' });
      }
      const bytes = blobs.get(body.url);
      if (
        !bytes ||
        createHash('sha256').update(bytes).digest('hex') !== body.archiveSha256
      ) {
        return jsonResponse(400, { error: 'pin', code: 'pin_mismatch' });
      }
      const manifest = JSON.parse(
        Buffer.from(decodeSkillArchive(bytes).manifestBytes).toString('utf8')
      );
      const key = `acme/${manifest.name}`;
      const existing = rows.get(key);
      if (
        existing &&
        (existing.skillSha256 !== manifest.skillSha256 ||
          existing.archiveSha256 !== body.archiveSha256 ||
          JSON.stringify(existing.image) !== JSON.stringify(manifest.image))
      ) {
        return jsonResponse(409, {
          error: 'different pin',
          code: 'pin_conflict',
        });
      }
      const row = {
        name: key,
        publisher: 'acme',
        slug: manifest.name,
        description: manifest.description,
        skillSha256: manifest.skillSha256,
        policySha256: manifest.policySha256,
        image: manifest.image,
        archiveSha256: body.archiveSha256,
        url: body.url,
        sizeBytes: body.sizeBytes,
        unchanged: Boolean(existing),
      };
      rows.set(key, row);
      return jsonResponse(existing ? 200 : 201, row);
    }
    if (
      method === 'GET' &&
      (href.includes('/api/v1/skills/') || href.includes('blob.vercel-storage.com'))
    ) {
      publicGets.push(auth ?? null);
    }
    if (method === 'GET' && href.endsWith('/api/v1/skills/acme/refund-policy')) {
      const row = rows.get('acme/refund-policy');
      if (!row) return jsonResponse(404, { error: 'missing', code: 'not_found' });
      return jsonResponse(200, row);
    }
    if (method === 'GET' && href.includes('blob.vercel-storage.com')) {
      const stored = blobs.get(href);
      if (!stored) return new Response('missing', { status: 404 });
      const bytes = Buffer.from(stored);
      if (corrupt) bytes[bytes.length - 1] ^= 0xff;
      return new Response(bytes);
    }
    return jsonResponse(500, { error: `unexpected ${method} ${href}` });
  };

  const published = await publishSkillToRegistry(path.join(root, 'pack-a'), {
    fetchImpl,
    registry,
    token: 'kno_test',
    categories: ['coding'],
  });
  assert.equal(published.ok, true);
  assert.equal(published.name, 'acme/refund-policy');
  assert.equal(published.unchanged, false);
  const again = await publishSkillToRegistry(path.join(root, 'pack-a'), {
    fetchImpl,
    registry,
    token: 'kno_test',
    categories: ['coding'],
  });
  assert.equal(again.unchanged, true);
  assert.equal(puts.length, 1);
  for (const headers of puts) {
    assert.equal(header(headers, 'authorization'), undefined);
  }

  const installed = await installSkillFromRegistry(
    'acme/refund-policy',
    path.join(root, 'installed'),
    { fetchImpl, registry }
  );
  assert.equal(
    existsSync(path.join(installed.dir, 'SKILL.md')),
    true
  );
  assert.equal(existsSync(path.join(installed.dir, 'knowledge.v5')), true);
  assert.ok(publicGets.length >= 2);
  for (const value of publicGets) assert.equal(value, null);

  const home = tempDir();
  const { saveCredentials } = await import('../bin/registry/credentials.mjs');
  await saveCredentials({
    registry: 'https://other.example',
    token: 'kno_other_token_value_1234567890',
    homeDir: home,
    env: { XDG_CONFIG_HOME: path.join(home, '.config') },
  });
  const fromCli = await installSkill('acme/refund-policy', {
    dir: path.join(root, 'from-cli'),
    registry,
    env: {
      HOME: home,
      XDG_CONFIG_HOME: path.join(home, '.config'),
      KNOLO_HUB_URL: 'https://ignored.example',
    },
    fetchImpl,
  });
  assert.equal(existsSync(path.join(fromCli.dir, 'SKILL.md')), true);

  corrupt = true;
  const flippedDir = path.join(root, 'flipped');
  await assert.rejects(
    () =>
      installSkillFromRegistry('acme/refund-policy', flippedDir, {
        fetchImpl,
        registry,
      }),
    /SKILL_PIN: downloaded skill pack does not match its SHA-256 pin/
  );
  assert.equal(existsSync(flippedDir), false);
  assert.equal(existsSync(path.join(flippedDir, 'refund-policy')), false);

  corrupt = false;
  rows.get('acme/refund-policy').skillSha256 = '0'.repeat(64);
  const liedDir = path.join(root, 'lied');
  await assert.rejects(
    () =>
      installSkillFromRegistry('acme/refund-policy', liedDir, {
        fetchImpl,
        registry,
      }),
    /SKILL_PIN: downloaded skill pack does not match the catalog pin/
  );
  assert.equal(existsSync(liedDir), false);
});

test('skill search and info read the public catalog without a token', async () => {
  const calls = [];
  function json(status, body) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }
  const fetchImpl = async (url, init = {}) => {
    const auth = init.headers
      ? Object.entries(init.headers).find(
          ([key]) => key.toLowerCase() === 'authorization'
        )
      : undefined;
    calls.push({ url: String(url), auth: auth?.[1] });
    const href = String(url);
    const parsed = new URL(href);
    if (parsed.pathname === '/api/v1/skills') {
      return json(200, {
        skills: [
          {
            name: 'acme/refund-policy',
            publisher: 'acme',
            slug: 'refund-policy',
            description: 'Annual enterprise refunds',
            skillSha256: 'aa',
            policySha256: 'bb',
            image: null,
            url: 'https://example.public.blob.vercel-storage.com/secret',
            archiveSha256: 'cc',
          },
          {
            name: 'acme/other',
            publisher: 'acme',
            slug: 'other',
            description: 'calendar block',
            skillSha256: 'dd',
            policySha256: 'ee',
            image: null,
          },
        ],
      });
    }
    if (href.endsWith('/api/v1/skills/acme/refund-policy')) {
      return json(200, {
        name: 'acme/refund-policy',
        publisher: 'acme',
        slug: 'refund-policy',
        description: 'Annual enterprise refunds',
        skillSha256: 'aa',
        policySha256: 'bb',
        image: { sha256: 'ff', stateRoot: 'sha256-1' },
        archiveSha256: 'cc',
        url: 'https://example.public.blob.vercel-storage.com/sha256/cc.knolo-skill',
        sizeBytes: 12,
      });
    }
    if (href.endsWith('/api/v1/skills/acme/missing')) {
      return json(404, { error: 'missing', code: 'not_found' });
    }
    throw new Error(`unexpected ${href}`);
  };

  const lines = [];
  const found = await searchSkills('enterprise refunds', {
    registry: 'https://hub.example.test',
    env: { KNOLO_HUB_URL: 'https://ignored.example' },
    fetchImpl,
    print: (line) => lines.push(line),
  });
  assert.equal(found.registry, 'https://hub.example.test');
  assert.equal(found.skills.length, 1);
  assert.equal(found.skills[0].slug, 'refund-policy');
  assert.equal(found.skills[0].url, undefined);
  assert.equal(found.skills[0].archiveSha256, undefined);
  assert.match(lines.join('\n'), /acme\/refund-policy/);
  assert.equal(calls[0].auth, undefined);
  const firstCatalog = new URL(calls[0].url);
  assert.equal(firstCatalog.origin, 'https://hub.example.test');
  assert.equal(firstCatalog.pathname, '/api/v1/skills');
  assert.equal(firstCatalog.searchParams.get('limit'), '100');
  assert.equal(firstCatalog.searchParams.get('cursor'), null);
  assert.equal(firstCatalog.searchParams.get('q'), null);

  const none = [];
  const empty = await searchSkills('not-in-catalog', {
    registry: 'https://hub.example.test',
    fetchImpl,
    print: (line) => none.push(line),
  });
  assert.equal(empty.skills.length, 0);
  assert.deepEqual(none, ['no skills']);

  const info = [];
  await infoSkill('acme/refund-policy', {
    registry: 'https://hub.example.test',
    fetchImpl,
    print: (line) => info.push(line),
  });
  assert.match(info.join('\n'), /archive sha256 {3}cc/);
  assert.match(info.join('\n'), /state root {7}sha256-1/);
  await assert.rejects(
    () =>
      infoSkill('acme/missing', {
        registry: 'https://hub.example.test',
        fetchImpl,
        print() {},
      }),
    /SKILL_HUB: acme\/missing was not found/
  );
  assert.equal(
    calls.some((call) => call.auth),
    false
  );

  const listed = [];
  const all = await listSkills({
    registry: 'https://hub.example.test',
    fetchImpl,
    print: (line) => listed.push(line),
  });
  assert.deepEqual(listed, ['acme/refund-policy', 'acme/other']);
  assert.equal(all.skills.length, 2);
  assert.equal(
    calls.some((call) => call.auth),
    false
  );

  const jsonLines = [];
  await listSkills({
    registry: 'https://hub.example.test',
    fetchImpl,
    json: true,
    print: (line) => jsonLines.push(line),
  });
  const parsed = JSON.parse(jsonLines.join('\n'));
  assert.equal(Array.isArray(parsed), true);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].publisher, 'acme');

  const emptyLines = [];
  const emptyCatalog = await listSkills({
    registry: 'https://hub.example.test',
    fetchImpl: async () =>
      json(200, {
        skills: [],
      }),
    print: (line) => emptyLines.push(line),
  });
  assert.equal(emptyCatalog.skills.length, 0);
  assert.deepEqual(emptyLines, ['no skills']);
});

test('skill install defaults to ~/.knolo/skills and rebuilds once', async (t) => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'calls.log');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const packed = run(
    ['skill', 'pack', path.join(root, 'refund-policy'), '--out', 'pack', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);
  const skills = path.join(home, '.knolo', 'skills');
  mkdirSync(path.join(home, '.knolo', 'box'), { recursive: true });
  writeFileSync(
    path.join(home, '.knolo', 'box', 'box.config.json'),
    `${JSON.stringify({
      scopes: { skills: { roots: ['~/.knolo/skills'] } },
    })}\n`
  );
  mkdirSync(bin);
  const box = writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> ${JSON.stringify(log)}
exit 0
`
  );
  const warnings = [];
  const installed = await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    env: { HOME: home, PATH: bin, KNOLO_BOX_LOG: log },
    print() {},
    printError: (line) => warnings.push(line),
  });
  assert.equal(installed.dir, path.join(skills, 'refund-policy'));
  assert.equal(existsSync(path.join(installed.dir, 'SKILL.md')), true);
  assert.equal(readFileSync(log, 'utf8').trim(), `build --config ${path.join(home, '.knolo', 'box', 'box.config.json')}`);
  assert.deepEqual(warnings, []);

  const outside = [];
  const elsewhere = path.join(root, 'elsewhere');
  await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    dir: elsewhere,
    env: { HOME: home, PATH: bin },
    print() {},
    printError: (line) => outside.push(line),
  });
  assert.equal(
    existsSync(path.join(elsewhere, 'refund-policy', 'SKILL.md')),
    true
  );
  assert.deepEqual(outside, [
    'This folder is not a Knolo skills root, so the install was not indexed.',
  ]);
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 1);

  const grokSkills = path.join(home, '.grok', 'skills');
  const configPath = path.join(home, '.knolo', 'box', 'box.config.json');
  writeFileSync(
    configPath,
    `${JSON.stringify({ grokHome: path.join(home, '.grok') })}\n`
  );
  const omitted = [];
  await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    dir: grokSkills,
    env: { HOME: home, PATH: bin, KNOLO_BOX_LOG: log },
    print() {},
    printError: (line) => omitted.push(line),
  });
  assert.deepEqual(omitted, []);
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 2);

  writeFileSync(
    configPath,
    `${JSON.stringify({
      scopes: { skills: { roots: ['~/.knolo/skills'] } },
    })}\n`
  );
  writeFileSync(
    box,
    `#!/bin/sh
printf '%s\\n' "$*" >> ${JSON.stringify(log)}
exit 3
`
  );
  rmSync(installed.dir, { recursive: true, force: true });
  const failed = [];
  const kept = await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    env: { HOME: home, PATH: bin, KNOLO_BOX_LOG: log },
    print() {},
    printError: (line) => failed.push(line),
  });
  assert.equal(existsSync(path.join(kept.dir, 'SKILL.md')), true);
  assert.deepEqual(failed, [
    'knolo-box build exited with status 3. The install was not indexed.',
  ]);

  rmSync(installed.dir, { recursive: true, force: true });
  const missingBox = [];
  const skipped = await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    env: { HOME: home, PATH: '' },
    print() {},
    printError: (line) => missingBox.push(line),
  });
  assert.equal(existsSync(path.join(skipped.dir, 'SKILL.md')), true);
  assert.deepEqual(missingBox, [
    'knolo-box is not on PATH. The install was not indexed.',
  ]);
});

test('skill install adds the hub skills root before rebuild', async () => {
  const root = tempDir();
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'calls.log');
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const packed = run(
    ['skill', 'pack', path.join(root, 'refund-policy'), '--out', 'pack', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);
  const configPath = path.join(home, '.knolo', 'box', 'box.config.json');
  mkdirSync(path.dirname(configPath), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({
      agentId: 'grok-bot',
      autoRebuild: true,
      scopes: { skills: { roots: ['/keep-me'] } },
    })}\n`
  );
  mkdirSync(bin);
  const box = writeBox(
    bin,
    `#!/bin/sh
printf '%s\\n' "$*" >> ${JSON.stringify(log)}
exit 0
`
  );
  await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    env: { HOME: home, PATH: bin },
    print() {},
    printError() {},
  });
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  assert.equal(config.agentId, 'grok-bot');
  assert.equal(config.autoRebuild, true);
  assert.equal(config.scopes.skills.roots.includes('/keep-me'), true);
  assert.equal(
    config.scopes.skills.roots.includes(path.join(home, '.knolo', 'skills')),
    true
  );
  assert.match(readFileSync(log, 'utf8'), /build --config /);
  rmSync(root, { recursive: true, force: true });
});

test('skill install writes the hub skills root as HOME spells it', async () => {
  const root = tempDir();
  const realHome = path.join(root, 'real-home');
  const home = path.join(root, 'home');
  const bin = path.join(root, 'bin');
  mkdirSync(realHome);
  symlinkSync(realHome, home, 'dir');
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const packed = run(
    ['skill', 'pack', path.join(root, 'refund-policy'), '--out', 'pack', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);
  const configPath = path.join(home, '.knolo', 'box', 'box.config.json');
  mkdirSync(path.dirname(configPath), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({ scopes: { skills: { roots: ['/keep-me'] } } })}\n`
  );
  mkdirSync(bin);
  const box = writeBox(bin, '#!/bin/sh\nexit 0\n');
  const errors = [];
  const install = (dir) =>
    installSkill(undefined, {
      pack: path.join(root, 'pack'),
      dir,
      env: { HOME: home, PATH: bin },
      print() {},
      printError(message) {
        errors.push(message);
      },
    });

  await install();
  const hubSkills = path.join(home, '.knolo', 'skills');
  const resolved = realpathSync(hubSkills);
  assert.notEqual(resolved, hubSkills);
  let roots = JSON.parse(readFileSync(configPath, 'utf8')).scopes.skills.roots;
  assert.deepEqual(roots, ['/keep-me', hubSkills]);
  assert.deepEqual(errors, []);

  // A second install through the resolved path is the same root.
  rmSync(path.join(resolved, 'refund-policy'), { recursive: true });
  await install(resolved);
  roots = JSON.parse(readFileSync(configPath, 'utf8')).scopes.skills.roots;
  assert.deepEqual(roots, ['/keep-me', hubSkills]);
  assert.deepEqual(errors, []);
  rmSync(root, { recursive: true, force: true });
});

function runAsync(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [cliPath, ...args]);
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
    child.on('close', (status) => {
      resolve({ status: status ?? 1, stdout, stderr });
    });
  });
}

test('skill install prints one line when the hub skill is missing', async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ code: 'not_found' }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const registry = `http://127.0.0.1:${port}`;
  try {
    const missing = await runAsync([
      'skill',
      'install',
      'acme/missing',
      '--registry',
      registry,
    ]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /^knolo: Registry resource not found\.\n$/);
    assert.doesNotMatch(missing.stderr, /\bat /);
    const debug = await runAsync([
      '--debug',
      'skill',
      'install',
      'acme/missing',
      '--registry',
      registry,
    ]);
    assert.equal(debug.status, 1);
    assert.match(debug.stderr, /\n {4}at /);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('research skills check, pack, and install from a local catalog', (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../..'
  );
  for (const name of ['research-and-cite', 'share-findings']) {
    const source = path.join(repo, 'examples', 'skills', name);
    const checked = run(['skill', 'check', source, '--json'], root);
    assert.equal(checked.status, 0, checked.stderr);
    const report = JSON.parse(checked.stdout);
    assert.equal(report.name, name);
    assert.match(report.receiptId, /^sr_/);
    const packed = run(
      ['skill', 'pack', source, '--out', name, '--json'],
      root
    );
    assert.equal(packed.status, 0, packed.stderr);
    const published = run(
      ['skill', 'publish', name, '--hub', 'catalog'],
      root
    );
    assert.equal(published.status, 0, published.stderr);
    const installed = run(
      [
        'skill',
        'install',
        name,
        '--hub',
        'catalog',
        '--dir',
        path.join(root, 'installed'),
      ],
      root
    );
    assert.equal(installed.status, 0, installed.stderr);
    const text = readFileSync(
      path.join(root, 'installed', name, 'SKILL.md'),
      'utf8'
    );
    assert.match(text, new RegExp(`^name: ${name}$`, 'm'));
    assert.match(text, /integrity check/);
    assertNoHostLayout(text);
  }
});

test('assertSkillPutUrl rejects bracketed IPv6, IPv4-mapped, CGNAT, and internal hosts', async () => {
  const { assertSkillPutUrl } = await import('../bin/skill.mjs');
  for (const blocked of [
    'https://[::1]/upload',
    'https://[::]/upload',
    'https://[fe80::1]/upload',
    'https://[fc00::1]/upload',
    'https://[fd12:3456:789a::1]/upload',
    'https://[::ffff:127.0.0.1]/upload',
    'https://[::ffff:10.0.0.5]/upload',
    'https://[::ffff:169.254.169.254]/upload',
    'https://100.64.0.1/upload',
    'https://192.0.0.1/upload',
    'https://192.0.2.1/upload',
    'https://198.18.0.1/upload',
    'https://198.51.100.1/upload',
    'https://203.0.113.1/upload',
    'https://224.0.0.1/upload',
    'https://service.internal/upload',
    'https://router.home.arpa/upload',
    'https://private.example.com/upload',
  ]) {
    assert.throws(
      () => assertSkillPutUrl(blocked),
      /refusing a private upload URL/,
      `expected ${blocked} to be rejected`
    );
  }

  for (const allowed of [
    'https://abc.public.blob.vercel-storage.com/sha256/test',
    'https://192.0.1.1/upload',
  ]) {
    assert.equal(assertSkillPutUrl(allowed), allowed);
  }
});

test('runSkillCli rejects unknown options, cross-subcommand flags, and extra positional arguments', async () => {
  const { runSkillCli } = await import('../bin/skill.mjs');
  for (const [args, pattern] of [
    [['init', 'my-skill', '--bogus'], /Unknown skill option "--bogus"/],
    [['init', 'my-skill', '--__proto__', 'x'], /Unknown skill option "--__proto__"/],
    [['init', 'my-skill', '--registry', 'https://hub.example'], /Unknown skill option "--registry" for init/],
    [['init', 'my-skill', 'stray'], /Unexpected skill argument "stray"/],
    [['check', '.', '--pack', 'x.knolo-skill'], /Unknown skill option "--pack" for check/],
    [['list', '--out', 'dist'], /Unknown skill option "--out" for list/],
    [['list', 'stray'], /Unexpected skill argument "stray"/],
    [['info', 'acme/refund', 'stray'], /Unexpected skill argument "stray"/],
  ]) {
    await assert.rejects(() => runSkillCli(args), pattern);
  }
});

function shQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function writeNodeBox(binDir, logPath) {
  const worker = path.join(binDir, 'fake-box.mjs');
  writeFileSync(
    worker,
    `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(logPath)}, process.argv.slice(2).join(' ') + '\\n');\n`
  );
  if (process.platform === 'win32') {
    writeFileSync(
      path.join(binDir, 'knolo-box.cmd'),
      `@"${process.execPath}" "${worker}" %*\r\n`
    );
  } else {
    const file = path.join(binDir, 'knolo-box');
    writeFileSync(
      file,
      `#!/bin/sh\nexec ${shQuote(process.execPath)} ${shQuote(worker)} "$@"\n`
    );
    chmodSync(file, 0o755);
  }
}

test('guidance and skill check reject Windows tilde, forward-slash drive, and UNC host paths', async (t) => {
  for (const hostPath of [
    '~\\.knolo\\skills\\policy.md',
    'C:/Users/alice/skills/policy.md',
    'd:/work/project/notes.md',
    '\\\\fileserver\\team\\skills\\policy.md',
    '\\\\10.0.0.5\\share\\docs',
  ]) {
    assert.match(
      guidanceError(`Read ${hostPath}.\n${receiptBody}`),
      /SKILL_GUIDANCE/,
      `expected host path ${hostPath} to be rejected`
    );
  }
  for (const allowed of [
    `See https://hub.knolo.dev/skills and knowledge/policy.md.\n${receiptBody}`,
    `Ratio 2:3/4, latency ~10ms, and note: keep citations deterministic.\n${receiptBody}`,
    `Split JSON escapes like "\\\\r\\\\n", \`\\\\n\\\\t\`, "\\\\u0020\\\\n", and \\\\alpha\\\\beta.\n${receiptBody}`,
  ]) {
    assert.equal(guidanceError(allowed), null);
  }

  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const skillDir = path.join(root, 'refund-policy');
  for (const badDesc of [
    'Read C:/Users/alice/skills before answering.',
    'Read ~\\.knolo\\skills before answering.',
    'Read \\\\fileserver\\team\\skills before answering.',
  ]) {
    writeFileSync(
      path.join(skillDir, 'SKILL.md'),
      `---\nname: refund-policy\ndescription: ${badDesc}\n---\n\n${receiptBody}\n`
    );
    const checked = run(['skill', 'check', skillDir], root);
    assert.notEqual(checked.status, 0, `expected check to reject: ${badDesc}`);
    assert.match(checked.stderr, /SKILL_GUIDANCE/);
  }

  // Escaped sequences like \r\n and \n\t in descriptions serialize with \\ in
  // manifest.json and must not trigger false-positive UNC rejections on pack.
  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    `---\nname: refund-policy\ndescription: Normalize \\r\\n and \\n\\t escapes before citing.\n---\n\nUse "\\\\r\\\\n" when quoting JSON.\n${receiptBody}\n`
  );
  const escapeChecked = run(['skill', 'check', skillDir], root);
  assert.equal(escapeChecked.status, 0, escapeChecked.stderr);
  const escapePacked = run(
    ['skill', 'pack', skillDir, '--out', 'escape-pack', '--json'],
    root
  );
  assert.equal(escapePacked.status, 0, escapePacked.stderr);

  // Tampering manifest.json with a JSON-escaped UNC path must still fail closed.
  const uncPack = path.join(root, 'unc-manifest-pack');
  cpSync(path.join(root, 'escape-pack'), uncPack, { recursive: true });
  const tamperedManifest = JSON.parse(
    readFileSync(path.join(uncPack, 'manifest.json'), 'utf8')
  );
  tamperedManifest.extra = '\\\\fileserver\\team\\skills';
  writeFileSync(
    path.join(uncPack, 'manifest.json'),
    `${JSON.stringify(tamperedManifest, null, 2)}\n`
  );
  await assert.rejects(
    () =>
      installSkill(undefined, {
        pack: uncPack,
        dir: path.join(root, 'unc-dest'),
        env: { USERPROFILE: path.join(root, 'home'), Path: '' },
        print() {},
        printError() {},
      }),
    /SKILL_PACK:.*home directory or a host layout/
  );
});

test('skill install honors USERPROFILE, HOMEDRIVE+HOMEPATH, mixed-case Path, and ~\\ Box roots', async (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const packed = run(
    ['skill', 'pack', path.join(root, 'refund-policy'), '--out', 'pack', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);

  const bin = path.join(root, 'bin');
  const log = path.join(root, 'calls.log');
  mkdirSync(bin, { recursive: true });
  writeNodeBox(bin, log);

  const winHome = path.join(root, 'win-home');
  const configPath = path.join(winHome, '.knolo', 'box', 'box.config.json');
  mkdirSync(path.dirname(configPath), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({ scopes: { skills: { roots: ['~\\.knolo\\skills'] } } })}\n`
  );

  const warnings = [];
  const installed = await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    env: { USERPROFILE: winHome, Path: bin },
    print() {},
    printError: (line) => warnings.push(line),
  });
  assert.equal(
    installed.dir,
    path.join(winHome, '.knolo', 'skills', 'refund-policy')
  );
  assert.equal(existsSync(path.join(installed.dir, 'SKILL.md')), true);
  assert.deepEqual(warnings, []);
  const calls = readFileSync(log, 'utf8').trim().split(/\r?\n/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], `build --config ${configPath}`);
  assert.deepEqual(
    JSON.parse(readFileSync(configPath, 'utf8')).scopes.skills.roots,
    ['~\\.knolo\\skills']
  );

  // grokHome spelled with Windows ~\ expands consistently with @knolo/box,
  // and undefined/empty case variants of PATH do not shadow a populated Path.
  writeFileSync(configPath, `${JSON.stringify({ grokHome: '~\\.grok' })}\n`);
  const grokWarnings = [];
  await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    dir: path.join(winHome, '.grok', 'skills'),
    env: { USERPROFILE: winHome, PATH: undefined, path: '', Path: bin },
    print() {},
    printError: (line) => grokWarnings.push(line),
  });
  assert.deepEqual(grokWarnings, []);
  assert.equal(readFileSync(log, 'utf8').trim().split(/\r?\n/).length, 2);

  // HOMEDRIVE + HOMEPATH fallback works when HOME and USERPROFILE are absent.
  const driveHome = path.join(root, 'drive-home');
  mkdirSync(driveHome, { recursive: true });
  const parsed = path.parse(driveHome);
  const homeDrive =
    process.platform === 'win32' ? driveHome.slice(0, 2) : parsed.root;
  const homePath =
    process.platform === 'win32'
      ? driveHome.slice(2)
      : driveHome.slice(parsed.root.length);
  const driveInstalled = await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    env: { HOMEDRIVE: homeDrive, HOMEPATH: homePath, Path: '' },
    print() {},
    printError() {},
  });
  assert.equal(
    driveInstalled.dir,
    path.join(driveHome, '.knolo', 'skills', 'refund-policy')
  );

  // On Windows, drive/path casing differences match the same canonical root.
  if (process.platform === 'win32') {
    const caseHome = path.join(root, 'Case-Home');
    const caseConfig = path.join(caseHome, '.knolo', 'box', 'box.config.json');
    const lowerRoot = path.join(caseHome, '.knolo', 'skills').toLowerCase();
    mkdirSync(path.dirname(caseConfig), { recursive: true });
    writeFileSync(
      caseConfig,
      `${JSON.stringify({ scopes: { skills: { roots: [lowerRoot] } } })}\n`
    );
    const caseWarnings = [];
    await installSkill(undefined, {
      pack: path.join(root, 'pack'),
      env: { USERPROFILE: caseHome, Path: bin },
      print() {},
      printError: (line) => caseWarnings.push(line),
    });
    assert.deepEqual(caseWarnings, []);
    assert.deepEqual(
      JSON.parse(readFileSync(caseConfig, 'utf8')).scopes.skills.roots,
      [lowerRoot]
    );
  }
});

test('skill install and local hub publish refuse the home directory root across HOME and USERPROFILE', async (t) => {
  const root = tempDir();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(run(['skill', 'init', 'refund-policy'], root).status, 0);
  const packed = run(
    ['skill', 'pack', path.join(root, 'refund-policy'), '--out', 'pack', '--json'],
    root
  );
  assert.equal(packed.status, 0, packed.stderr);

  const userHome = path.join(root, 'user-home');
  mkdirSync(userHome, { recursive: true });

  // Local pack install directly into USERPROFILE fails closed without writing.
  await assert.rejects(
    () =>
      installSkill(undefined, {
        pack: path.join(root, 'pack'),
        dir: userHome,
        env: { USERPROFILE: userHome },
        print() {},
        printError() {},
      }),
    /SKILL_PACK:.*not the home directory itself/
  );
  assert.equal(existsSync(path.join(userHome, 'refund-policy')), false);

  // Registry install directly into USERPROFILE fails closed before any fetch.
  let fetchCalled = false;
  await assert.rejects(
    () =>
      installSkill('acme/refund-policy', {
        dir: userHome,
        env: { USERPROFILE: userHome },
        fetchImpl: () => {
          fetchCalled = true;
          throw new Error('unexpected network call');
        },
        print() {},
        printError() {},
      }),
    /SKILL_PACK:.*not the home directory itself/
  );
  assert.equal(fetchCalled, false);

  // Direct installSkillFromRegistry also fails closed before any fetch.
  await assert.rejects(
    () =>
      installSkillFromRegistry('acme/refund-policy', userHome, {
        registry: 'https://hub.knolo.dev',
        env: { USERPROFILE: userHome },
        fetchImpl: () => {
          fetchCalled = true;
          throw new Error('unexpected network call');
        },
      }),
    /SKILL_PACK:.*not the home directory itself/
  );
  assert.equal(fetchCalled, false);

  // Publishing to --hub equal to the user's home directory fails closed.
  const publishEnv = { ...process.env, HOME: userHome, USERPROFILE: userHome };
  const publishDirect = spawnSync(
    process.execPath,
    [cliPath, 'skill', 'publish', path.join(root, 'pack'), '--hub', userHome],
    { cwd: root, env: publishEnv, encoding: 'utf8' }
  );
  assert.notEqual(publishDirect.status, 0);
  assert.match(publishDirect.stderr, /SKILL_PACK:.*not the home directory itself/);
  assert.equal(existsSync(path.join(userHome, 'refund-policy')), false);

  // Installing into a sibling directory sharing a prefix (e.g. user-home vs
  // user-home-2) or a subdirectory beneath USERPROFILE remains allowed.
  const siblingDir = path.join(root, 'user-home-2');
  const siblingOk = await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    dir: siblingDir,
    env: { USERPROFILE: userHome, Path: '' },
    print() {},
    printError() {},
  });
  assert.equal(siblingOk.dir, path.join(siblingDir, 'refund-policy'));
  assert.equal(existsSync(path.join(siblingOk.dir, 'SKILL.md')), true);

  const subdir = path.join(userHome, 'my-skills');
  const ok = await installSkill(undefined, {
    pack: path.join(root, 'pack'),
    dir: subdir,
    env: { USERPROFILE: userHome, Path: '' },
    print() {},
    printError() {},
  });
  assert.equal(ok.dir, path.join(subdir, 'refund-policy'));
  assert.equal(existsSync(path.join(ok.dir, 'SKILL.md')), true);
});
