import assert from 'node:assert/strict';
import test from 'node:test';
import { runSkillCli } from '../bin/skill.mjs';

test('runSkillCli rejects duplicate value flags, whitespace values, single-dash flags, and stray help/commandless options', async () => {
  for (const [args, pattern] of [
    [
      ['init', 'demo', '--dir', 'a', '--dir', 'b'],
      /Duplicate skill option "--dir"/,
    ],
    [
      ['pack', '.', '--out', 'a', '--out', 'b'],
      /Duplicate skill option "--out"/,
    ],
    [
      [
        'list',
        '--registry',
        'https://a.example',
        '--registry',
        'https://b.example',
      ],
      /Duplicate skill option "--registry"/,
    ],
    [['init', 'demo', '--dir', '   '], /Missing value for --dir/],
    [['publish', 'pack', '--category', '   '], /Missing value for --category/],
    [['list', '-x'], /Unknown skill option "-x"/],
    [
      ['--registry', 'https://hub.example'],
      /Unknown skill option "--registry" without a skill command/,
    ],
    [['help', 'extra'], /Unexpected skill argument "extra"/],
    [['help', '--json'], /Unknown skill option "--json" for help/],
    [['bogus', '--help'], /Unknown skill command "bogus"/],
  ]) {
    await assert.rejects(() => runSkillCli(args), pattern, args.join(' '));
  }
});
