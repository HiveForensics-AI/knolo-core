import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createKnowledgeImageV5, knowledgePolicyRootV5 } from '@knolo/core';
import { publishSkillToRegistry, SKILL_PACK_FORMAT } from '../bin/skill.mjs';

const cliPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../bin/knolo.mjs'
);

const encoder = new TextEncoder();

// Assemble synthetic test tokens dynamically so static scanners do not flag
// test fixtures as real credentials.
const SYNTHETIC_GITHUB_PAT = `ghp_${'A1b2C3d4E5f6G7h8I9j0K1l2'}`;
const SYNTHETIC_AWS_KEY = `AKIA${'0123456789ABCDEF'}`;
const SYNTHETIC_PRIVATE_KEY = `-----BEGIN ${'PRIVATE KEY-----'}`;

function runCli(args, cwd) {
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

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function validSkillMd(name, extraBody = '', description) {
  const desc =
    description ?? `Cite the pinned Knolo image for ${name} before answering.`;
  return `---
name: ${name}
description: ${desc}
---

# ${name}

The host owns the model. This skill does not call one.

1. Search the pinned image for this skill.
2. Include the receipt id in the reply.
3. A receipt is an integrity check. It does not mean a claim is proven. SATISFIED means the evidence requirements were met.
4. Do not skip the pin. Do not invent a passage.
${extraBody ? `\n${extraBody}\n` : ''}`;
}

function writeHandcraftedPack(
  packDir,
  { name, skillMd, objects, policyOverride, manifestExtra }
) {
  mkdirSync(packDir, { recursive: true });
  const policy = policyOverride ?? {
    version: 1,
    default: 'deny',
    rules: [
      {
        effect: 'allow',
        action: 'query',
        principal: `skill:${name}`,
        kind: 'chunk',
      },
      {
        effect: 'allow',
        action: 'read',
        principal: `skill:${name}`,
        kind: 'chunk',
      },
    ],
  };
  const policyBytes = Buffer.from(`${JSON.stringify(policy, null, 2)}\n`);
  const skillBytes = Buffer.from(skillMd, 'utf8');
  let image = null;
  if (objects) {
    image = createKnowledgeImageV5({
      actor: 'knolo-skill',
      policy,
      objects,
    });
    assert.equal(image.commit.policyRoot, knowledgePolicyRootV5(policy));
    writeFileSync(path.join(packDir, 'knowledge.v5'), image.bytes);
  }
  const description =
    /^description:[ ]*(.*)$/mu.exec(skillMd)?.[1]?.trim() ?? '';
  const manifest = {
    format: SKILL_PACK_FORMAT,
    name,
    description,
    skillSha256: sha256Hex(skillBytes),
    policySha256: sha256Hex(policyBytes),
    image: image
      ? { sha256: sha256Hex(image.bytes), stateRoot: image.stateRoot }
      : null,
    ...manifestExtra,
  };
  writeFileSync(
    path.join(packDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`
  );
  writeFileSync(path.join(packDir, 'SKILL.md'), skillBytes);
  writeFileSync(path.join(packDir, 'policy.json'), policyBytes);
}

test('skill check and pack reject secrets in SKILL.md even without knowledge files', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-skill-secret-md-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  assert.equal(runCli(['skill', 'init', 'token-leak'], root).status, 0);
  const skillDir = path.join(root, 'token-leak');
  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    validSkillMd('token-leak', `Use token ${SYNTHETIC_GITHUB_PAT} for tests.`)
  );

  const checked = runCli(['skill', 'check', skillDir], root);
  assert.notEqual(checked.status, 0);
  assert.match(checked.stderr, /SKILL_SECRET/);
  assert.match(checked.stderr, /github-token/);
  assert.equal(checked.stderr.includes(SYNTHETIC_GITHUB_PAT), false);

  const outPack = path.join(root, 'out-pack');
  const packed = runCli(['skill', 'pack', skillDir, '--out', outPack], root);
  assert.notEqual(packed.status, 0);
  assert.match(packed.stderr, /SKILL_SECRET/);
  assert.match(packed.stderr, /github-token/);
  assert.equal(packed.stderr.includes(SYNTHETIC_GITHUB_PAT), false);
  assert.equal(existsSync(outPack), false);

  // Also check secrets embedded in the frontmatter description (including line-anchored env secrets).
  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    validSkillMd('token-leak', '', `Cite pin with ${SYNTHETIC_AWS_KEY}.`)
  );
  const descCheck = runCli(['skill', 'check', skillDir], root);
  assert.notEqual(descCheck.status, 0);
  assert.match(descCheck.stderr, /SKILL_SECRET/);
  assert.match(descCheck.stderr, /aws-access-key/);
  assert.equal(descCheck.stderr.includes(SYNTHETIC_AWS_KEY), false);

  const syntheticDbUrl = `DATABASE_${'URL=postgres://user:pass@host/db'}`;
  writeFileSync(
    path.join(skillDir, 'SKILL.md'),
    validSkillMd('token-leak', '', syntheticDbUrl)
  );
  const envDescCheck = runCli(['skill', 'check', skillDir], root);
  assert.notEqual(envDescCheck.status, 0);
  assert.match(envDescCheck.stderr, /SKILL_SECRET/);
  assert.match(envDescCheck.stderr, /env-secret/);
  assert.equal(envDescCheck.stderr.includes(syntheticDbUrl), false);
});

test('skill check and pack reject secrets inside knowledge files without writing a pack', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-skill-secret-know-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  assert.equal(runCli(['skill', 'init', 'aws-leak'], root).status, 0);
  const skillDir = path.join(root, 'aws-leak');
  writeFileSync(
    path.join(skillDir, 'knowledge', 'ops.md'),
    `Deployment key: ${SYNTHETIC_AWS_KEY}\n`
  );

  const checked = runCli(['skill', 'check', skillDir], root);
  assert.notEqual(checked.status, 0);
  assert.match(checked.stderr, /SKILL_SECRET/);
  assert.match(checked.stderr, /aws-access-key/);
  assert.equal(checked.stderr.includes(SYNTHETIC_AWS_KEY), false);

  const outPack = path.join(root, 'aws-pack');
  const packed = runCli(['skill', 'pack', skillDir, '--out', outPack], root);
  assert.notEqual(packed.status, 0);
  assert.match(packed.stderr, /SKILL_SECRET/);
  assert.match(packed.stderr, /aws-access-key/);
  assert.equal(packed.stderr.includes(SYNTHETIC_AWS_KEY), false);
  assert.equal(existsSync(outPack), false);
});

test('skill publish --hub rejects handcrafted packs containing secrets or private scopes', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-skill-secret-hub-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const hubDir = path.join(root, 'hub');

  // 1. Secret in SKILL.md of a pre-built pack.
  const mdPack = path.join(root, 'md-secret-pack');
  writeHandcraftedPack(mdPack, {
    name: 'md-secret',
    skillMd: validSkillMd('md-secret', SYNTHETIC_PRIVATE_KEY),
    objects: null,
  });
  const mdPub = runCli(['skill', 'publish', mdPack, '--hub', hubDir], root);
  assert.notEqual(mdPub.status, 0);
  assert.match(mdPub.stderr, /SKILL_SECRET/);
  assert.match(mdPub.stderr, /private-key/);
  assert.equal(mdPub.stderr.includes(SYNTHETIC_PRIVATE_KEY), false);
  assert.equal(existsSync(path.join(hubDir, 'md-secret')), false);

  // 2. Secret in knowledge.v5 chunk of a handcrafted pack.
  const imgPack = path.join(root, 'img-secret-pack');
  writeHandcraftedPack(imgPack, {
    name: 'img-secret',
    skillMd: validSkillMd('img-secret'),
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode(`Service key ${SYNTHETIC_GITHUB_PAT}\n`),
        meta: { namespace: 'img-secret', source: 'notes.md' },
      },
    ],
  });
  const imgPub = runCli(['skill', 'publish', imgPack, '--hub', hubDir], root);
  assert.notEqual(imgPub.status, 0);
  assert.match(imgPub.stderr, /SKILL_SECRET/);
  assert.match(imgPub.stderr, /github-token/);
  assert.equal(imgPub.stderr.includes(SYNTHETIC_GITHUB_PAT), false);
  assert.equal(existsSync(path.join(hubDir, 'img-secret')), false);

  // 3. Private scope ('memory' and 'transcripts') in knowledge.v5.
  for (const privateScope of ['memory', 'transcripts']) {
    const scopePack = path.join(root, `scope-${privateScope}-pack`);
    const skillName = `scope-${privateScope}`;
    writeHandcraftedPack(scopePack, {
      name: skillName,
      skillMd: validSkillMd(skillName),
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode('Personal note that must not be published.\n'),
          meta: { scope: privateScope, source: 'diary.md' },
        },
      ],
    });
    const scopePub = runCli(
      ['skill', 'publish', scopePack, '--hub', hubDir],
      root
    );
    assert.notEqual(scopePub.status, 0);
    assert.match(scopePub.stderr, /SKILL_SECRET/);
    assert.match(scopePub.stderr, new RegExp(`private scope ${privateScope}`));
    assert.equal(existsSync(path.join(hubDir, skillName)), false);
  }
  // 4. Secret in policy.json (without image and with matching policyRoot) and manifest.json.
  const policyNoImgPack = path.join(root, 'policy-no-img-pack');
  writeHandcraftedPack(policyNoImgPack, {
    name: 'policy-no-img',
    skillMd: validSkillMd('policy-no-img'),
    objects: null,
    policyOverride: {
      version: 1,
      default: 'deny',
      rules: [],
      note: SYNTHETIC_GITHUB_PAT,
    },
  });
  const policyNoImgPub = runCli(
    ['skill', 'publish', policyNoImgPack, '--hub', hubDir],
    root
  );
  assert.notEqual(policyNoImgPub.status, 0);
  assert.match(policyNoImgPub.stderr, /SKILL_SECRET/);
  assert.match(policyNoImgPub.stderr, /policy\.json/);
  assert.match(policyNoImgPub.stderr, /github-token/);
  assert.equal(policyNoImgPub.stderr.includes(SYNTHETIC_GITHUB_PAT), false);
  assert.equal(existsSync(path.join(hubDir, 'policy-no-img')), false);

  const policyWithImgPack = path.join(root, 'policy-with-img-pack');
  writeHandcraftedPack(policyWithImgPack, {
    name: 'policy-with-img',
    skillMd: validSkillMd('policy-with-img'),
    objects: [
      {
        kind: 'chunk',
        bytes: encoder.encode('Harmless chunk text.\n'),
        meta: { namespace: 'policy-with-img', source: 'notes.md' },
      },
    ],
    policyOverride: {
      version: 1,
      default: 'deny',
      rules: [
        {
          effect: 'allow',
          action: 'query',
          principal: `skill:${SYNTHETIC_AWS_KEY}`,
          kind: 'chunk',
        },
      ],
    },
  });
  const policyWithImgPub = runCli(
    ['skill', 'publish', policyWithImgPack, '--hub', hubDir],
    root
  );
  assert.notEqual(policyWithImgPub.status, 0);
  assert.match(policyWithImgPub.stderr, /SKILL_SECRET/);
  assert.match(policyWithImgPub.stderr, /policy\.json/);
  assert.match(policyWithImgPub.stderr, /aws-access-key/);
  assert.equal(policyWithImgPub.stderr.includes(SYNTHETIC_AWS_KEY), false);
  assert.equal(existsSync(path.join(hubDir, 'policy-with-img')), false);

  const manifestPack = path.join(root, 'manifest-secret-pack');
  writeHandcraftedPack(manifestPack, {
    name: 'manifest-secret',
    skillMd: validSkillMd('manifest-secret'),
    objects: null,
    manifestExtra: { notes: `token=${SYNTHETIC_GITHUB_PAT}` },
  });
  const manifestPub = runCli(
    ['skill', 'publish', manifestPack, '--hub', hubDir],
    root
  );
  assert.notEqual(manifestPub.status, 0);
  assert.match(manifestPub.stderr, /SKILL_SECRET/);
  assert.match(manifestPub.stderr, /manifest\.json/);
  assert.match(manifestPub.stderr, /github-token/);
  assert.equal(manifestPub.stderr.includes(SYNTHETIC_GITHUB_PAT), false);
  assert.equal(existsSync(path.join(hubDir, 'manifest-secret')), false);

  // 5. JSON-encoded secrets (env-secret, escaped newline, Unicode escape) in policy.json and manifest.json.
  const syntheticApiEnv = `API_${'KEY=syntheticsecretvalue'}`;
  const jsonEnvPolicyPack = path.join(root, 'json-env-policy-pack');
  writeHandcraftedPack(jsonEnvPolicyPack, {
    name: 'json-env-policy',
    skillMd: validSkillMd('json-env-policy'),
    objects: null,
    policyOverride: {
      version: 1,
      default: 'deny',
      rules: [],
      note: syntheticApiEnv,
    },
  });
  const jsonEnvPolicyPub = runCli(
    ['skill', 'publish', jsonEnvPolicyPack, '--hub', hubDir],
    root
  );
  assert.notEqual(jsonEnvPolicyPub.status, 0);
  assert.match(jsonEnvPolicyPub.stderr, /SKILL_SECRET/);
  assert.match(jsonEnvPolicyPub.stderr, /policy\.json/);
  assert.match(jsonEnvPolicyPub.stderr, /env-secret/);
  assert.equal(jsonEnvPolicyPub.stderr.includes(syntheticApiEnv), false);
  assert.equal(existsSync(path.join(hubDir, 'json-env-policy')), false);

  const syntheticEscapedPat = `\\u0067hp_${'A1b2C3d4E5f6G7h8I9j0K1l2'}`;
  const syntheticDbUrl = `DATABASE_${'URL=postgres://user:pass@host/db'}`;
  const jsonEscapedPolicyPack = path.join(root, 'json-escaped-policy-pack');
  writeHandcraftedPack(jsonEscapedPolicyPack, {
    name: 'json-escaped-policy',
    skillMd: validSkillMd('json-escaped-policy'),
    objects: null,
  });
  const escapedPolicyPath = path.join(jsonEscapedPolicyPack, 'policy.json');
  const escapedSkillBytes = Buffer.from(
    validSkillMd('json-escaped-policy'),
    'utf8'
  );
  const escapedPolicyBytes = Buffer.from(
    `{"version":1,"default":"deny","rules":[],"note":"info\\n${syntheticDbUrl}"}\n`,
    'utf8'
  );
  writeFileSync(escapedPolicyPath, escapedPolicyBytes);
  const escapedManifest = {
    format: SKILL_PACK_FORMAT,
    name: 'json-escaped-policy',
    description:
      'Cite the pinned Knolo image for json-escaped-policy before answering.',
    skillSha256: sha256Hex(escapedSkillBytes),
    policySha256: sha256Hex(escapedPolicyBytes),
    image: null,
  };
  writeFileSync(
    path.join(jsonEscapedPolicyPack, 'manifest.json'),
    `${JSON.stringify(escapedManifest, null, 2)}\n`
  );
  const escapedPolicyPub = runCli(
    ['skill', 'publish', jsonEscapedPolicyPack, '--hub', hubDir],
    root
  );
  assert.notEqual(escapedPolicyPub.status, 0);
  assert.match(escapedPolicyPub.stderr, /SKILL_SECRET/);
  assert.match(escapedPolicyPub.stderr, /policy\.json/);
  assert.match(escapedPolicyPub.stderr, /env-secret/);
  assert.equal(escapedPolicyPub.stderr.includes(syntheticDbUrl), false);
  assert.equal(existsSync(path.join(hubDir, 'json-escaped-policy')), false);

  const unicodeManifestPack = path.join(root, 'unicode-manifest-pack');
  writeHandcraftedPack(unicodeManifestPack, {
    name: 'unicode-manifest',
    skillMd: validSkillMd('unicode-manifest'),
    objects: null,
  });
  const cleanPolicyBytes = Buffer.from(
    `${JSON.stringify({ version: 1, default: 'deny', rules: [] }, null, 2)}\n`,
    'utf8'
  );
  const cleanSkillBytes = Buffer.from(validSkillMd('unicode-manifest'), 'utf8');
  writeFileSync(
    path.join(unicodeManifestPack, 'policy.json'),
    cleanPolicyBytes
  );
  writeFileSync(
    path.join(unicodeManifestPack, 'manifest.json'),
    `{"format":"${SKILL_PACK_FORMAT}","name":"unicode-manifest","description":"Cite the pinned Knolo image for unicode-manifest before answering.","skillSha256":"${sha256Hex(cleanSkillBytes)}","policySha256":"${sha256Hex(cleanPolicyBytes)}","image":null,"note":"${syntheticEscapedPat}"}\n`
  );
  const unicodeManifestPub = runCli(
    ['skill', 'publish', unicodeManifestPack, '--hub', hubDir],
    root
  );
  assert.notEqual(unicodeManifestPub.status, 0);
  assert.match(unicodeManifestPub.stderr, /SKILL_SECRET/);
  assert.match(unicodeManifestPub.stderr, /manifest\.json/);
  assert.match(unicodeManifestPub.stderr, /github-token/);
  assert.equal(unicodeManifestPub.stderr.includes(SYNTHETIC_GITHUB_PAT), false);
  assert.equal(existsSync(path.join(hubDir, 'unicode-manifest')), false);

  // Duplicate JSON keys and deeply nested arrays must not shadow or bypass token scanning.
  const nestedPad = `${'['.repeat(6000)}${']'.repeat(6000)}`;
  const dupNestedPack = path.join(root, 'dup-nested-manifest-pack');
  writeHandcraftedPack(dupNestedPack, {
    name: 'dup-nested-manifest',
    skillMd: validSkillMd('dup-nested-manifest'),
    objects: null,
  });
  const dupSkillBytes = Buffer.from(
    validSkillMd('dup-nested-manifest'),
    'utf8'
  );
  writeFileSync(path.join(dupNestedPack, 'policy.json'), cleanPolicyBytes);
  writeFileSync(
    path.join(dupNestedPack, 'manifest.json'),
    `{"format":"${SKILL_PACK_FORMAT}","name":"dup-nested-manifest","description":"Cite the pinned Knolo image for dup-nested-manifest before answering.","skillSha256":"${sha256Hex(dupSkillBytes)}","policySha256":"${sha256Hex(cleanPolicyBytes)}","image":null,"pad":${nestedPad},"note":"${syntheticEscapedPat}","note":"clean"}\n`
  );
  const dupNestedPub = runCli(
    ['skill', 'publish', dupNestedPack, '--hub', hubDir],
    root
  );
  assert.notEqual(dupNestedPub.status, 0);
  assert.match(dupNestedPub.stderr, /SKILL_SECRET/);
  assert.match(dupNestedPub.stderr, /manifest\.json/);
  assert.match(dupNestedPub.stderr, /github-token/);
  assert.equal(dupNestedPub.stderr.includes(SYNTHETIC_GITHUB_PAT), false);
  assert.equal(existsSync(path.join(hubDir, 'dup-nested-manifest')), false);

  // Quoted SKILL.md frontmatter values must not bypass env-secret checks.
  const quotedFmDir = path.join(root, 'quoted-fm-skill');
  mkdirSync(path.join(quotedFmDir, 'knowledge'), { recursive: true });
  writeFileSync(
    path.join(quotedFmDir, 'SKILL.md'),
    `---\nname: quoted-fm-skill\ndescription: "${syntheticDbUrl}"\n---\n\n# quoted-fm-skill\n\nCite the receipt for every claim. A receipt is an integrity check. It does not mean a claim is proven.\n`
  );
  const quotedFmCheck = runCli(['skill', 'check', quotedFmDir], root);
  assert.notEqual(quotedFmCheck.status, 0);
  assert.match(quotedFmCheck.stderr, /SKILL_SECRET/);
  assert.match(quotedFmCheck.stderr, /SKILL\.md/);
  assert.match(quotedFmCheck.stderr, /env-secret/);
  assert.equal(quotedFmCheck.stderr.includes(syntheticDbUrl), false);
});

test('publishSkillToRegistry rejects secrets and private scopes before any network request', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'knolo-skill-secret-reg-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const cases = [
    {
      name: 'reg-md-secret',
      skillMd: validSkillMd('reg-md-secret', `Token ${SYNTHETIC_GITHUB_PAT}`),
      objects: null,
      expected: /github-token/,
      forbidden: SYNTHETIC_GITHUB_PAT,
    },
    {
      name: 'reg-img-secret',
      skillMd: validSkillMd('reg-img-secret'),
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode(`Key ${SYNTHETIC_AWS_KEY}`),
          meta: { namespace: 'reg-img-secret', source: 'creds.md' },
        },
      ],
      expected: /aws-access-key/,
      forbidden: SYNTHETIC_AWS_KEY,
    },
    {
      name: 'reg-policy-secret',
      skillMd: validSkillMd('reg-policy-secret'),
      objects: null,
      policyOverride: {
        version: 1,
        default: 'deny',
        rules: [],
        note: SYNTHETIC_AWS_KEY,
      },
      expected: /policy\.json.*aws-access-key/,
      forbidden: SYNTHETIC_AWS_KEY,
    },
    {
      name: 'reg-manifest-secret',
      skillMd: validSkillMd('reg-manifest-secret'),
      objects: null,
      manifestExtra: { notes: SYNTHETIC_GITHUB_PAT },
      expected: /manifest\.json.*github-token/,
      forbidden: SYNTHETIC_GITHUB_PAT,
    },
    {
      name: 'reg-private-scope',
      skillMd: validSkillMd('reg-private-scope'),
      objects: [
        {
          kind: 'chunk',
          bytes: encoder.encode('Private transcript text.\n'),
          meta: { scope: 'transcripts', source: 'chat.md' },
        },
      ],
      expected: /private scope transcripts/,
      forbidden: null,
    },
  ];

  for (const item of cases) {
    const packDir = path.join(root, item.name);
    writeHandcraftedPack(packDir, item);
    let fetchCalls = 0;
    await assert.rejects(
      () =>
        publishSkillToRegistry(packDir, {
          registry: 'https://hub.example',
          token: 'kno_test',
          categories: ['security'],
          async fetchImpl() {
            fetchCalls += 1;
            throw new Error('fetch must not be called for blocked skill pack');
          },
        }),
      (error) => {
        assert.match(error.message, /SKILL_SECRET/);
        assert.match(error.message, item.expected);
        if (item.forbidden) {
          assert.equal(error.message.includes(item.forbidden), false);
        }
        return true;
      }
    );
    assert.equal(fetchCalls, 0);
  }
});
