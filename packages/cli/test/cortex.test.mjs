import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildPack } from '../../core/dist/index.js';

const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

test('cortex help says verification is not a truth verdict', () => {
  const help = run(['cortex', '--help'], process.cwd());
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /does not mean the answer is true/);
  assert.match(help.stdout, /does not mean a claim is proven/);
  assert.doesNotMatch(help.stdout, /Claim proven/);
});

test('cortex find, explain, verify, and refuse a tampered trace', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-'));
  try {
    const bytes = await buildPack([
      { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
      { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
    ]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);
    const found = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'], dir);
    assert.equal(found.status, 0, found.stderr);
    assert.match(found.stdout, /^ANSWERED sha256-/);
    const trace = JSON.parse(readFileSync(path.join(dir, 'candidates.json'), 'utf8'));
    assert.equal(trace.format, 'knolo-cortex-trace-1');
    assert.equal(trace.answer.text, '');
    const explained = run(['cortex', 'explain', 'candidates.json'], dir);
    assert.equal(explained.status, 0, explained.stderr);
    assert.match(explained.stdout, /valve inspection/);
    const verified = run(['cortex', 'verify', '--image', image, '--answer', 'candidates.json'], dir);
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /^ok sha256-/);
    trace.answer.gaps.push({ subquestion: trace.question, reason: 'tampered' });
    writeFileSync(path.join(dir, 'tampered.json'), `${JSON.stringify(trace, null, 2)}\n`);
    const bad = run(['cortex', 'verify', '--image', image, '--answer', 'tampered.json'], dir);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /CORTEX_ROOT_MISMATCH/);
    const again = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'], dir);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /Refusing to overwrite/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cortex runs from a global install where @knolo/core is nested under the CLI', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-global-'));
  try {
    // npm install -g keeps dependencies inside the package folder, so there
    // is no @knolo/core next to @knolo/cli.
    const cliRoot = path.join(dir, 'lib/node_modules/@knolo/cli');
    cpSync(path.resolve(process.cwd(), 'bin'), path.join(cliRoot, 'bin'), { recursive: true });
    cpSync(path.resolve(process.cwd(), 'package.json'), path.join(cliRoot, 'package.json'));
    mkdirSync(path.join(cliRoot, 'node_modules/@knolo'), { recursive: true });
    symlinkSync(path.resolve(process.cwd(), '../core'), path.join(cliRoot, 'node_modules/@knolo/core'), 'junction');
    const bytes = await buildPack([
      { id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' },
      { id: 'beta', text: 'Beta inspection of the pump failed on Tuesday.' },
    ]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);
    const result = spawnSync(
      process.execPath,
      [path.join(cliRoot, 'bin/knolo.mjs'), 'cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'],
      { cwd: dir, encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^ANSWERED sha256-/);
    const verified = spawnSync(
      process.execPath,
      [path.join(cliRoot, 'bin/knolo.mjs'), 'cortex', 'verify', '--image', image, '--answer', 'candidates.json'],
      { cwd: dir, encoding: 'utf8' }
    );
    assert.equal(verified.status, 0, verified.stderr);
    assert.match(verified.stdout, /^ok sha256-/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cortex rejects value flags with a missing value instead of reading the next flag', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-flags-'));
  try {
    const bytes = await buildPack([{ id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' }]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);
    const found = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'], dir);
    assert.equal(found.status, 0, found.stderr);

    const base = {
      find: ['cortex', 'find', image, '--question', 'valve inspection'],
      ask: ['cortex', 'ask', image, '--question', 'valve inspection'],
      verify: ['cortex', 'verify', '--image', image, '--answer', 'candidates.json'],
    };
    const cases = [
      ['find', '--question'],
      ['find', '--top-k'],
      ['find', '--policy'],
      ['find', '--out'],
      ['ask', '--graph'],
      ['ask', '--plan'],
      ['ask', '--mode'],
      ['ask', '--created-at'],
      ['verify', '--image'],
      ['verify', '--answer'],
      ['verify', '--graph'],
      ['verify', '--question'],
    ];
    for (const [sub, flag] of cases) {
      for (const tail of [[], [''], ['--out', 'swallowed.json']]) {
        const result = run([...base[sub], flag, ...tail], dir);
        const label = `${sub} ${flag} ${JSON.stringify(tail)}`;
        assert.equal(result.status, 1, label);
        assert.match(result.stderr, new RegExp(`^knolo: Missing value for ${flag}\\.\\n`), label);
        assert.equal(result.stdout, '', label);
      }
    }
    for (const name of ['swallowed.json', '--out', '--answer', '--image']) {
      assert.equal(existsSync(path.join(dir, name)), false, name);
    }

    const explained = run(['cortex', 'explain', '--answer'], dir);
    assert.equal(explained.status, 1);
    assert.match(explained.stderr, /^knolo: Missing value for --answer\./);

    const negative = run([...base.find, '--top-k', '-1'], dir);
    assert.equal(negative.status, 1);
    assert.match(negative.stderr, /--top-k must be a positive integer/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cortex rejects cross-subcommand flags, duplicate flags, stray positionals, short flags, and non-decimal --top-k', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-strict-'));
  try {
    const bytes = await buildPack([{ id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' }]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);
    const found = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', 'candidates.json'], dir);
    assert.equal(found.status, 0, found.stderr);

    const crossCases = [
      ['cortex', 'find', image, '--question', 'valve', '--mode', 'evidence_answer'],
      ['cortex', 'find', image, '--question', 'valve', '--graph', 'g.json'],
      ['cortex', 'find', image, '--question', 'valve', '--plan', 'p.json'],
      ['cortex', 'find', image, '--question', 'valve', '--created-at', '2026-01-01'],
      ['cortex', 'find', image, '--question', 'valve', '--image', image],
      ['cortex', 'find', image, '--question', 'valve', '--answer', 'candidates.json'],
      ['cortex', 'ask', image, '--question', 'valve', '--top-k', '5'],
      ['cortex', 'ask', image, '--question', 'valve', '--image', image],
      ['cortex', 'ask', image, '--question', 'valve', '--answer', 'candidates.json'],
      ['cortex', 'explain', 'candidates.json', '--question', 'valve'],
      ['cortex', 'explain', 'candidates.json', '--out', 'ignored.json'],
      ['cortex', 'verify', '--image', image, '--answer', 'candidates.json', '--out', 'ignored.json'],
      ['cortex', 'verify', '--image', image, '--answer', 'candidates.json', '--policy', 'p.json'],
      ['cortex', 'verify', '--image', image, '--answer', 'candidates.json', '--top-k', '5'],
      ['cortex', 'verify', '--image', image, '--answer', 'candidates.json', '--mode', 'find_relevant'],
    ];
    for (const args of crossCases) {
      const res = run(args, dir);
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, /Unknown flag --.+ for cortex /, args.join(' '));
    }

    const dupCases = [
      ['cortex', 'find', image, '--question', 'a', '--question', 'b'],
      ['cortex', 'ask', image, '--question', 'a', '--out', 'a.json', '--out', 'b.json'],
      ['cortex', 'explain', '--answer', 'candidates.json', '--answer', 'candidates.json'],
      ['cortex', 'verify', '--image', image, '--image', image, '--answer', 'candidates.json'],
    ];
    for (const args of dupCases) {
      const res = run(args, dir);
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, /Duplicate flag --/, args.join(' '));
    }

    const extraPosCases = [
      ['cortex', 'find', image, 'extra.knolo', '--question', 'valve'],
      ['cortex', 'ask', image, 'extra.knolo', '--question', 'valve'],
      ['cortex', 'explain', 'candidates.json', 'extra.json'],
      ['cortex', 'verify', '--image', image, '--answer', 'candidates.json', 'extra.json'],
    ];
    for (const args of extraPosCases) {
      const res = run(args, dir);
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, /Unexpected argument/, args.join(' '));
    }

    const bothExplain = run(['cortex', 'explain', 'candidates.json', '--answer', 'candidates.json'], dir);
    assert.equal(bothExplain.status, 1);
    assert.match(bothExplain.stderr, /Cannot combine positional answer path with --answer/);

    const shortFlag = run(['cortex', 'verify', '--image', image, '--answer', 'candidates.json', '-q'], dir);
    assert.equal(shortFlag.status, 1);
    assert.match(shortFlag.stderr, /Unknown flag -q/);

    for (const badTopK of ['0', '1e2', '0x10', ' 10 ', '+10', '10.0', '99999999999999999999']) {
      const res = run(['cortex', 'find', image, '--question', 'valve', '--top-k', badTopK], dir);
      assert.equal(res.status, 1, badTopK);
      assert.match(res.stderr, /--top-k must be a positive integer/, badTopK);
    }

    assert.equal(existsSync(path.join(dir, 'ignored.json')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cortex refuses dangling symlink --out targets without creating target file', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-symlink-'));
  try {
    const bytes = await buildPack([{ id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' }]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);

    const victim = path.join(dir, 'outside-target.json');
    const outLink = path.join(dir, 'candidates-link.json');
    symlinkSync(victim, outLink, 'file');

    const res = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', outLink], dir);
    assert.equal(res.status, 1, 'dangling symlink --out must fail closed');
    assert.match(res.stderr, /Refusing to overwrite/);
    assert.equal(existsSync(victim), false, 'dangling symlink target must not be created');
    assert.ok(lstatSync(outLink).isSymbolicLink());

    // ask shares the output writer. Exercise a relative link before and after its target exists.
    const answer = path.join(dir, 'answer.json');
    symlinkSync(path.basename(victim), answer, 'file');
    const ask = ['cortex', 'ask', image, '--mode', 'find_relevant', '--question', 'valve inspection', '--out', answer];
    const missing = run(ask, dir);
    assert.equal(missing.status, 1, missing.stderr);
    assert.match(missing.stderr, /Refusing to overwrite/);
    assert.equal(existsSync(victim), false);
    writeFileSync(victim, 'original');
    const existing = run(ask, dir);
    assert.equal(existing.status, 1, existing.stderr);
    assert.match(existing.stderr, /Refusing to overwrite/);
    assert.equal(readFileSync(victim, 'utf8'), 'original');
    assert.ok(lstatSync(answer).isSymbolicLink());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cortex fails closed on non-object --policy and --answer JSON and whitespace-only flag values', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-cortex-hardening-'));
  try {
    const bytes = await buildPack([{ id: 'alpha', text: 'Alpha inspection of the valve passed on Monday.' }]);
    const image = path.join(dir, 'knowledge.knolo');
    writeFileSync(image, bytes);

    // 1. Non-object --policy files must fail closed cleanly (never throw raw TypeError or mutate arrays).
    for (const [idx, rawJson] of ['null', '[]', '"strict"', '42'].entries()) {
      const policyFile = path.join(dir, `bad-policy-${idx}.json`);
      writeFileSync(policyFile, rawJson);
      const res = run(['cortex', 'find', image, '--question', 'valve inspection', '--policy', policyFile, '--top-k', '3'], dir);
      assert.equal(res.status, 1, rawJson);
      assert.match(res.stderr, /Cortex policy file must contain a JSON object/, rawJson);
      assert.doesNotMatch(res.stderr, /TypeError/, rawJson);
    }

    // 2. Non-object --answer files must fail closed cleanly in both verify and explain.
    for (const [idx, rawJson] of ['null', '[]', '"bad"', '123'].entries()) {
      const ansFile = path.join(dir, `bad-answer-${idx}.json`);
      writeFileSync(ansFile, rawJson);
      const vRes = run(['cortex', 'verify', '--image', image, '--answer', ansFile], dir);
      assert.equal(vRes.status, 1, `verify ${rawJson}`);
      assert.match(vRes.stderr, /Cortex answer file must contain a JSON object/, `verify ${rawJson}`);
      assert.doesNotMatch(vRes.stderr, /TypeError/, `verify ${rawJson}`);

      const eRes = run(['cortex', 'explain', ansFile], dir);
      assert.equal(eRes.status, 1, `explain ${rawJson}`);
      assert.match(eRes.stderr, /Cortex answer file must contain a JSON object/, `explain ${rawJson}`);
      assert.doesNotMatch(eRes.stderr, /TypeError/, `explain ${rawJson}`);
    }

    // 3. Whitespace-only flag values must be rejected and never write whitespace filenames.
    const wsOut = run(['cortex', 'find', image, '--question', 'valve inspection', '--out', '   '], dir);
    assert.equal(wsOut.status, 1, 'whitespace --out must fail');
    assert.match(wsOut.stderr, /Missing value for --out/);
    assert.equal(existsSync(path.join(dir, '   ')), false, 'whitespace file must not be written');

    const wsQuestion = run(['cortex', 'find', image, '--question', '   '], dir);
    assert.equal(wsQuestion.status, 1, 'whitespace --question must fail');
    assert.match(wsQuestion.stderr, /Missing value for --question/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('icp frontend vite.config.ts pickNetwork and pickCanisterId avoid local fallback on ic, guard own properties, and leave unset network undefined', () => {
  const viteConfigPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../templates/icp-knowledge-canister/frontend/vite.config.ts'
  );
  const req = createRequire(import.meta.url);
  const ts = req('typescript');
  const source = readFileSync(viteConfigPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    fileName: 'vite.config.ts',
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      strict: true,
      esModuleInterop: true,
    },
  });
  assert.deepEqual(transpiled.diagnostics ?? [], []);

  const moduleObj = { exports: {} };
  const fakeRequire = (specifier) => {
    if (specifier === '@vitejs/plugin-react') {
      return { __esModule: true, default: () => ({}) };
    }
    if (specifier === 'vite') {
      return {
        defineConfig: (fn) => fn,
        loadEnv: () => ({}),
      };
    }
    if (specifier === 'node:fs' || specifier === 'node:path') {
      return req(specifier);
    }
    throw new Error(`Unexpected import: ${specifier}`);
  };
  const runner = new Function('require', 'exports', 'module', '__dirname', '__filename', transpiled.outputText);
  runner(
    fakeRequire,
    moduleObj.exports,
    moduleObj,
    path.dirname(viteConfigPath),
    viteConfigPath
  );

  const mod = moduleObj.exports;
  assert.equal(typeof mod.pickNetwork, 'function');
  assert.equal(typeof mod.pickCanisterId, 'function');

  // 1. Unset network must stay undefined so runtime isLocalPage() is not shadowed by hardcoded "local".
  assert.equal(mod.pickNetwork({}), undefined);
  assert.equal(mod.pickNetwork({ DFX_NETWORK: '  ic  ' }), 'ic');

  const canisterIds = { knolo_knowledge: { local: 'bkyz2-fmaaa-aaaaa-qaaaq-cai' } };

  // 2. Mainnet ic build must not silently fall back to .dfx/local canister ID.
  assert.equal(mod.pickCanisterId({}, canisterIds, 'ic'), undefined);

  // 3. Local or unset network still falls back to local canister ID.
  assert.equal(mod.pickCanisterId({}, canisterIds, 'local'), 'bkyz2-fmaaa-aaaaa-qaaaq-cai');
  assert.equal(mod.pickCanisterId({}, canisterIds, undefined), 'bkyz2-fmaaa-aaaaa-qaaaq-cai');

  // 4. Prototype property names and revoked proxies fail closed without throwing.
  assert.equal(mod.pickCanisterId({}, canisterIds, 'toString'), undefined);
  assert.equal(mod.pickCanisterId({}, canisterIds, 'constructor'), undefined);
  const revoked = Proxy.revocable({}, {});
  revoked.revoke();
  assert.equal(mod.pickCanisterId({}, { knolo_knowledge: revoked.proxy }, 'local'), undefined);
});
