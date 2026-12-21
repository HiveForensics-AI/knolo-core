// Build the Apache-2.0 Rust Async / Tokio Reliability Pack V5 image and pins.
// Usage: node examples/rust-async-reliability-pack/build.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const skillsDir = path.join(here, 'skills');
const verifyDir = path.join(here, 'verification');

const coreUrl = pathToFileURL(
  path.join(repo, 'packages/core/dist/index.js')
).href;
const core = await import(coreUrl);

const policy = {
  version: 1,
  default: 'deny',
  rules: [
    {
      effect: 'allow',
      action: 'query',
      principal: 'box:reader',
      kind: 'chunk',
    },
    {
      effect: 'allow',
      action: 'read',
      principal: 'box:reader',
      kind: 'chunk',
    },
  ],
};

const skillDirs = readdirSync(skillsDir)
  .filter((name) => !name.startsWith('.'))
  .sort();

const objects = skillDirs.map((dir) => {
  const relPath = `skills/${dir}/SKILL.md`;
  const text = readFileSync(path.join(skillsDir, dir, 'SKILL.md'), 'utf8');
  return {
    kind: 'chunk',
    bytes: new TextEncoder().encode(text),
    meta: { scope: 'skills', path: relPath, license: 'Apache-2.0' },
  };
});

const image = core.createKnowledgeImageV5({
  actor: 'knolo-box',
  policy,
  objects,
});

const publishReport = core.checkKnowledgePublishV5(image.bytes, {
  license: 'Apache-2.0',
});
assert.equal(
  publishReport.ok,
  true,
  `publish check failed: ${JSON.stringify(publishReport.findings)}`
);

const sha256 = createHash('sha256').update(image.bytes).digest('hex');

mkdirSync(verifyDir, { recursive: true });
writeFileSync(path.join(verifyDir, 'skills.v5'), image.bytes);
writeFileSync(
  path.join(verifyDir, 'policy.json'),
  `${JSON.stringify(policy, null, 2)}\n`
);
const pins = {
  license: 'Apache-2.0',
  scopes: {
    skills: {
      sha256,
      stateRoot: image.stateRoot,
      bytes: image.bytes.byteLength,
      chunks: objects.length,
    },
  },
};
writeFileSync(
  path.join(verifyDir, 'pins.json'),
  `${JSON.stringify(pins, null, 2)}\n`
);
writeFileSync(
  path.join(verifyDir, 'publish-report.json'),
  `${JSON.stringify(publishReport, null, 2)}\n`
);

console.log(
  JSON.stringify(
    {
      ok: true,
      sha256,
      stateRoot: image.stateRoot,
      bytes: image.bytes.byteLength,
      chunks: objects.length,
      license: 'Apache-2.0',
    },
    null,
    2
  )
);
