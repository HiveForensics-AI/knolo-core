import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('skill pack and check name the directory that has no readable SKILL.md', async () => {
  const { runSkillCli } = await import('../bin/skill.mjs');
  const parent = mkdtempSync(path.join(tmpdir(), 'knolo-skill-input-'));
  const emptyDir = path.join(parent, 'empty-skill');
  mkdirSync(emptyDir);

  // A directory that exists but has no SKILL.md at all.
  await assert.rejects(
    () => runSkillCli(['pack', emptyDir]),
    /SKILL_INPUT: .* has no readable SKILL\.md \(ENOENT\)/
  );
  await assert.rejects(
    () => runSkillCli(['check', emptyDir]),
    /SKILL_INPUT: .* has no readable SKILL\.md \(ENOENT\)/
  );

  // A directory that does not exist.
  await assert.rejects(
    () => runSkillCli(['pack', path.join(parent, 'missing-skill')]),
    /SKILL_INPUT: .* has no readable SKILL\.md \(ENOENT\)/
  );

  // A path that is a plain file, not a skill directory.
  const notADir = path.join(parent, 'not-a-dir');
  writeFileSync(notADir, 'not a directory');
  await assert.rejects(
    () => runSkillCli(['pack', notADir]),
    /SKILL_INPUT: .* has no readable SKILL\.md \(ENOTDIR\)/
  );

  // A SKILL.md entry that itself is a directory.
  const dirSkill = path.join(parent, 'dir-skill');
  mkdirSync(path.join(dirSkill, 'SKILL.md'), { recursive: true });
  await assert.rejects(
    () => runSkillCli(['pack', dirSkill]),
    /SKILL_INPUT: .* has no readable SKILL\.md \(EISDIR\)/
  );
});
