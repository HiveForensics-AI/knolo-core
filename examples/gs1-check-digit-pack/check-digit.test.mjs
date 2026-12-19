import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { PassThrough } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { classifyGs1 } from './check-digit.mjs';
import {
  MAX_PINS_BYTES,
  ensureSafeExportDir,
  promoteWithRollback,
  readRegularFileBoundedNoFollowOrNull,
  stageVerifiedSkills,
  validateAndCanonicalizePins,
  writeTempFileExclusive,
} from './build.mjs';
import {
  attachBoundedLineReader,
  parseJsonRpcEnvelope,
  runQuery,
  validateInitializeResult,
} from './query.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const scriptPath = path.join(here, 'check-digit.mjs');
const buildPath = path.join(here, 'build.mjs');

function runScript(targetPath, args, options = {}) {
  return spawnSync(process.execPath, [targetPath, ...args], {
    encoding: 'utf8',
    ...options,
  });
}

test(
  'check-digit.mjs runs via a symlinked directory path and exits 1 on invalid digit',
  { skip: process.platform === 'win32' },
  () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-symlink-'));
    try {
      const linkDir = path.join(tmp, 'pack-link');
      symlinkSync(here, linkDir, 'dir');
      const linkedScript = path.join(linkDir, 'check-digit.mjs');

      const bad = runScript(linkedScript, ['6291041500214']);
      assert.equal(bad.status, 1);
      const badJson = JSON.parse(bad.stdout);
      assert.equal(badJson.ok, false);
      assert.equal(badJson.expectedCheckDigit, 3);
      assert.equal(badJson.actualCheckDigit, 4);

      const good = runScript(linkedScript, ['6291041500213']);
      assert.equal(good.status, 0);
      const goodJson = JSON.parse(good.stdout);
      assert.equal(goodJson.ok, true);
      assert.equal(goodJson.kind, 'GTIN-13');
      assert.equal(goodJson.family, 'GTIN');
      assert.equal(goodJson.digits, 13);
      assert.equal(goodJson.paddedTo14, false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
);

test('check-digit.mjs rejects extra arguments in both verify and --data modes', () => {
  const extraVerify = runScript(scriptPath, ['62910415', '00213']);
  assert.equal(extraVerify.status, 1);
  assert.equal(JSON.parse(extraVerify.stdout).ok, false);

  const extraData = runScript(scriptPath, ['--data', '629104150021', 'extra']);
  assert.equal(extraData.status, 1);
  assert.equal(JSON.parse(extraData.stdout).ok, false);
});

test('check-digit.mjs validates all five GS1 lengths, check digit 0, and rejects non-ASCII digits', () => {
  const validCases = [
    {
      input: '96385074',
      family: 'GTIN',
      digits: 8,
      kind: 'GTIN-8',
      paddedTo14: false,
      check: 4,
    },
    {
      input: '036000291452',
      family: 'GTIN',
      digits: 12,
      kind: 'GTIN-12',
      paddedTo14: false,
      check: 2,
    },
    {
      input: '6291041500213',
      family: 'GTIN',
      digits: 13,
      kind: 'GTIN-13',
      paddedTo14: false,
      check: 3,
    },
    // Native GTIN-14 with non-zero indicator digit '1'
    {
      input: '10614141000415',
      family: 'GTIN',
      digits: 14,
      kind: 'GTIN-14',
      paddedTo14: false,
      check: 5,
    },
    // SSCC-18
    {
      input: '376123450000000016',
      family: 'SSCC',
      digits: 18,
      kind: 'SSCC',
      paddedTo14: false,
      check: 6,
    },
    // Check digit 0 case (GTIN-8: 12345670 -> 1*3+2+3*3+4+5*3+6+7*3 = 60 -> 0)
    {
      input: '12345670',
      family: 'GTIN',
      digits: 8,
      kind: 'GTIN-8',
      paddedTo14: false,
      check: 0,
    },
  ];
  for (const c of validCases) {
    const res = runScript(scriptPath, [c.input]);
    assert.equal(res.status, 0, c.input);
    const json = JSON.parse(res.stdout);
    assert.equal(json.ok, true);
    assert.equal(json.family, c.family);
    assert.equal(json.digits, c.digits);
    assert.equal(json.kind, c.kind);
    assert.equal(json.paddedTo14, c.paddedTo14);
    assert.equal(json.expectedCheckDigit, c.check);
    assert.equal(json.actualCheckDigit, c.check);
  }

  // Non-ASCII digits must be rejected in both modes.
  for (const nonAscii of ['٦٢٩١٠٤١٥٠٠٢١٣', '６２９１０４１５００２１３']) {
    const v = runScript(scriptPath, [nonAscii]);
    assert.equal(v.status, 1);
    assert.equal(JSON.parse(v.stdout).ok, false);
    const d = runScript(scriptPath, ['--data', nonAscii.slice(0, -1)]);
    assert.equal(d.status, 1);
    assert.equal(JSON.parse(d.stdout).ok, false);
  }
});

test('check-digit.mjs distinguishes zero-padded 14-digit GTIN from native GTIN-14 in both verify and --data modes', () => {
  const paddedVerify = runScript(scriptPath, ['06291041500213']);
  assert.equal(paddedVerify.status, 0);
  assert.deepEqual(JSON.parse(paddedVerify.stdout), {
    input: '06291041500213',
    family: 'GTIN',
    digits: 14,
    kind: 'GTIN-14-padded',
    paddedTo14: true,
    expectedCheckDigit: 3,
    actualCheckDigit: 3,
    ok: true,
  });

  const paddedData = runScript(scriptPath, ['--data', '0629104150021']);
  assert.equal(paddedData.status, 0);
  assert.deepEqual(JSON.parse(paddedData.stdout), {
    dataDigits: '0629104150021',
    family: 'GTIN',
    digits: 14,
    kind: 'GTIN-14-padded',
    paddedTo14: true,
    checkDigit: 3,
    full: '06291041500213',
    ok: true,
  });

  const nativeData = runScript(scriptPath, ['--data', '1061414100041']);
  assert.equal(nativeData.status, 0);
  assert.deepEqual(JSON.parse(nativeData.stdout), {
    dataDigits: '1061414100041',
    family: 'GTIN',
    digits: 14,
    kind: 'GTIN-14',
    paddedTo14: false,
    checkDigit: 5,
    full: '10614141000415',
    ok: true,
  });

  const badLen = runScript(scriptPath, ['--data', '12']);
  assert.equal(badLen.status, 1);
  assert.equal(JSON.parse(badLen.stdout).ok, false);
});

test(
  'build.mjs ignores ambient KNOLO_BOX_FILES, resolves relative publisher dir from any cwd, and refuses symlinked output targets',
  { skip: process.platform === 'win32' },
  () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-build-sec-'));
    try {
      const ambientFiles = path.join(tmp, 'ambient-files');
      mkdirSync(ambientFiles, { recursive: true });
      writeFileSync(
        path.join(ambientFiles, 'secret.md'),
        '# unrelated local file\n'
      );

      // 1. Export with KNOLO_BOX_FILES set and a relative KNOLO_PACK_PUBLISHER from tmp cwd.
      const cleanOut = path.join(tmp, 'clean-out');
      const res = runScript(buildPath, ['--out', cleanOut], {
        cwd: tmp,
        env: {
          ...process.env,
          KNOLO_BOX_FILES: ambientFiles,
          KNOLO_PACK_PUBLISHER: './rel-pub',
        },
      });
      assert.equal(res.status, 0, res.stderr || res.stdout);
      const outFiles = readdirSync(cleanOut).sort();
      assert.deepEqual(outFiles, [
        'export-report.json',
        'pins.json',
        'skills.v5',
      ]);
      const report = JSON.parse(
        readFileSync(path.join(cleanOut, 'export-report.json'), 'utf8')
      );
      assert.deepEqual(
        report.images.map((i) => i.scope),
        ['skills']
      );

      // 2. Symlinked output directory must be rejected without touching sentinel files.
      const sentinelDir = path.join(tmp, 'sentinel-target');
      mkdirSync(sentinelDir, { recursive: true });
      writeFileSync(path.join(sentinelDir, 'skills.v5'), 'SENTINEL');
      const linkedOut = path.join(tmp, 'linked-out');
      symlinkSync(sentinelDir, linkedOut, 'dir');
      const symDirRes = runScript(buildPath, ['--out', linkedOut], {
        cwd: repo,
      });
      assert.notEqual(symDirRes.status, 0);
      assert.equal(
        readFileSync(path.join(sentinelDir, 'skills.v5'), 'utf8'),
        'SENTINEL'
      );

      // 3. Symlinked destination file must be rejected without touching sentinel target.
      const fileOut = path.join(tmp, 'file-out');
      mkdirSync(fileOut, { recursive: true });
      const sentinelFile = path.join(tmp, 'sentinel-file');
      writeFileSync(sentinelFile, 'KEEP');
      symlinkSync(sentinelFile, path.join(fileOut, 'skills.v5'));
      const symFileRes = runScript(buildPath, ['--out', fileOut], {
        cwd: repo,
      });
      assert.notEqual(symFileRes.status, 0);
      assert.equal(readFileSync(sentinelFile, 'utf8'), 'KEEP');
      assert.equal(existsSync(path.join(fileOut, 'export-report.json')), false);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
);

test('build.mjs reports residual unexpected .v5 files in export directory without deleting them', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-residual-'));
  try {
    const outDir = path.join(tmp, 'out');
    mkdirSync(outDir, { recursive: true });
    const residual = path.join(outDir, 'files.v5');
    writeFileSync(residual, 'USER-DATA');
    const res = runScript(buildPath, ['--out', outDir], { cwd: repo });
    assert.notEqual(res.status, 0);
    assert.match(res.stderr, /Unexpected residual image\(s\).*files\.v5/);
    assert.equal(readFileSync(residual, 'utf8'), 'USER-DATA');

    // Positive control in the same directory once the residual file is removed.
    unlinkSync(residual);
    const okRes = runScript(buildPath, ['--out', outDir], { cwd: repo });
    assert.equal(okRes.status, 0, okRes.stderr);
    assert.equal(existsSync(path.join(outDir, 'skills.v5')), true);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('classifyGs1 validates input type, ASCII digits, and length consistency', () => {
  assert.equal(classifyGs1(null), null);
  assert.equal(classifyGs1(undefined), null);
  assert.equal(classifyGs1(12345678), null);
  assert.equal(classifyGs1(''), null);
  assert.equal(classifyGs1('abcdefghijklm', 14), null);
  assert.equal(classifyGs1('1234567', 14), null);
  assert.equal(classifyGs1('0123456789012', 14)?.kind, 'GTIN-14-padded');
  assert.equal(classifyGs1('01234567890128')?.kind, 'GTIN-14-padded');
  assert.equal(classifyGs1('10614141007346')?.kind, 'GTIN-14');
  assert.equal(classifyGs1('006141411234567897')?.kind, 'SSCC');
});

test(
  'build.mjs supports --out=<dir>, rejects unknown options, and blocks symlinked parents, broken symlinks, and atomic export-report symlink',
  { skip: process.platform === 'win32' },
  () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-hardening-'));
    try {
      // 1. Unknown CLI option fails closed instead of falling back to verification/.
      const badOpt = runScript(buildPath, ['--unknown-flag'], { cwd: repo });
      assert.notEqual(badOpt.status, 0);

      // 2. --out=<dir> form works.
      const eqOut = path.join(tmp, 'eq-out');
      const eqRes = runScript(buildPath, [`--out=${eqOut}`], { cwd: repo });
      assert.equal(eqRes.status, 0, eqRes.stderr);
      assert.equal(existsSync(path.join(eqOut, 'skills.v5')), true);
      assert.equal(existsSync(path.join(eqOut, 'export-report.json')), true);
      assert.equal(existsSync(path.join(eqOut, 'pins.json')), true);

      // 3. Symlinked parent ancestor must be rejected without creating subdir in target.
      const sentinelTarget = path.join(tmp, 'sentinel-target');
      mkdirSync(sentinelTarget, { recursive: true });
      const linkedParent = path.join(tmp, 'linked-parent');
      symlinkSync(sentinelTarget, linkedParent, 'dir');
      const nestedUnderLink = path.join(linkedParent, 'sub');
      const parentSymRes = runScript(buildPath, ['--out', nestedUnderLink], {
        cwd: repo,
      });
      assert.notEqual(parentSymRes.status, 0);
      assert.equal(existsSync(path.join(sentinelTarget, 'sub')), false);

      // 4. Broken symlink as export directory must be rejected cleanly.
      const brokenDir = path.join(tmp, 'broken-dir');
      symlinkSync(path.join(tmp, 'nonexistent-dir-target'), brokenDir, 'dir');
      const brokenDirRes = runScript(buildPath, ['--out', brokenDir], {
        cwd: repo,
      });
      assert.notEqual(brokenDirRes.status, 0);

      // 5. Broken symlink as export-report.json must fail BEFORE touching existing skills.v5.
      const atomicOut = path.join(tmp, 'atomic-out');
      mkdirSync(atomicOut, { recursive: true });
      writeFileSync(path.join(atomicOut, 'skills.v5'), 'ORIGINAL-V5');
      symlinkSync(
        path.join(tmp, 'nonexistent-report-target'),
        path.join(atomicOut, 'export-report.json')
      );
      const brokenReportRes = runScript(buildPath, ['--out', atomicOut], {
        cwd: repo,
      });
      assert.notEqual(brokenReportRes.status, 0);
      assert.equal(
        readFileSync(path.join(atomicOut, 'skills.v5'), 'utf8'),
        'ORIGINAL-V5'
      );

      // 6. Live symlink as export-report.json must fail BEFORE touching existing skills.v5.
      const liveAtomicOut = path.join(tmp, 'live-atomic-out');
      mkdirSync(liveAtomicOut, { recursive: true });
      writeFileSync(path.join(liveAtomicOut, 'skills.v5'), 'KEEP-V5');
      const reportSentinel = path.join(tmp, 'report-sentinel.json');
      writeFileSync(reportSentinel, 'KEEP-REPORT');
      symlinkSync(
        reportSentinel,
        path.join(liveAtomicOut, 'export-report.json')
      );
      const liveReportRes = runScript(buildPath, ['--out', liveAtomicOut], {
        cwd: repo,
      });
      assert.notEqual(liveReportRes.status, 0);
      assert.equal(
        readFileSync(path.join(liveAtomicOut, 'skills.v5'), 'utf8'),
        'KEEP-V5'
      );
      assert.equal(readFileSync(reportSentinel, 'utf8'), 'KEEP-REPORT');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
);

test('query.mjs exits non-zero cleanly when KNOLO_MCP_CONFIG is missing or invalid', () => {
  const queryPath = path.join(here, 'query.mjs');
  const envWithoutConfig = { ...process.env };
  delete envWithoutConfig.KNOLO_MCP_CONFIG;
  const missingRes = runScript(queryPath, ['SSCC check digit'], {
    cwd: repo,
    env: envWithoutConfig,
  });
  assert.notEqual(missingRes.status, 0);
  assert.match(missingRes.stderr, /Set KNOLO_MCP_CONFIG/);

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-bad-cfg-'));
  try {
    const missingFile = path.join(tmp, 'does-not-exist.json');
    const missingFileRes = runScript(queryPath, ['SSCC check digit'], {
      cwd: repo,
      env: { ...envWithoutConfig, KNOLO_MCP_CONFIG: missingFile },
    });
    assert.notEqual(missingFileRes.status, 0);
    assert.match(missingFileRes.stderr, /KNOLO_MCP_CONFIG file not found/);

    const invalidFile = path.join(tmp, 'invalid.json');
    writeFileSync(invalidFile, '{not-valid-json');
    const invalidRes = runScript(queryPath, ['SSCC check digit'], {
      cwd: repo,
      env: { ...envWithoutConfig, KNOLO_MCP_CONFIG: invalidFile },
    });
    assert.notEqual(invalidRes.status, 0);
    assert.ok(invalidRes.stderr.trim().length > 0);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('build.mjs G1/G2: rollback on partial rename failure and reject exportDir identity swap', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-g1-g2-'));
  try {
    // G2: 3-byte sentinels must stay 3/3/3 if the 2nd rename fails.
    const outDir = path.join(tmp, 'out');
    mkdirSync(outDir, { recursive: true });
    const imgDest = path.join(outDir, 'skills.v5');
    const pinsDest = path.join(outDir, 'pins.json');
    const repDest = path.join(outDir, 'export-report.json');
    writeFileSync(imgDest, 'OLD');
    writeFileSync(pinsDest, 'PIN');
    writeFileSync(repDest, 'REP');

    const dirStat = lstatSync(outDir);
    let renameCount = 0;
    assert.throws(
      () =>
        promoteWithRollback(
          outDir,
          dirStat,
          [
            {
              name: 'skills.v5',
              dest: imgDest,
              data: Buffer.alloc(22834, 0x41),
            },
            { name: 'pins.json', dest: pinsDest, data: '{"version":1}\n' },
            {
              name: 'export-report.json',
              dest: repDest,
              data: '{"ok":true}\n',
            },
          ],
          (src, dst) => {
            renameCount += 1;
            if (renameCount === 2) {
              const err = new Error('Simulated rename failure');
              err.code = 'EIO';
              throw err;
            }
            renameSync(src, dst);
          }
        ),
      /Simulated rename failure/
    );
    assert.equal(readFileSync(imgDest, 'utf8'), 'OLD');
    assert.equal(readFileSync(pinsDest, 'utf8'), 'PIN');
    assert.equal(readFileSync(repDest, 'utf8'), 'REP');

    // G1: exportDir identity mismatch before promotion must fail without writing.
    const otherDir = path.join(tmp, 'other');
    mkdirSync(otherDir, { recursive: true });
    const wrongStat = lstatSync(otherDir);
    assert.throws(
      () =>
        promoteWithRollback(outDir, wrongStat, [
          { name: 'skills.v5', dest: imgDest, data: 'NEW' },
        ]),
      /Export directory identity changed/
    );
    assert.equal(readFileSync(imgDest, 'utf8'), 'OLD');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test(
  'build.mjs G3: rejects symlinked skills/ root and unexpected external skill sources',
  { skip: process.platform === 'win32' },
  () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-g3-'));
    try {
      const fakePack = path.join(tmp, 'pack');
      const outsideSkills = path.join(tmp, 'outside-skills');
      mkdirSync(fakePack, { recursive: true });
      mkdirSync(path.join(outsideSkills, 'side'), { recursive: true });
      writeFileSync(path.join(outsideSkills, 'side', 'SKILL.md'), 'EXTERNAL');
      symlinkSync(outsideSkills, path.join(fakePack, 'skills'), 'dir');

      const destStage = path.join(tmp, 'stage');
      assert.throws(
        () => stageVerifiedSkills(fakePack, destStage),
        /Refusing symlinked or non-directory skills root/
      );

      // Positive check on the real pack directory.
      stageVerifiedSkills(here, destStage);
      assert.equal(
        existsSync(
          path.join(destStage, 'gs1-check-digit-algorithm', 'SKILL.md')
        ),
        true
      );
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
);

test('build.mjs G4/G5/G6: bounded non-blocking pin read, zero orphan temps on write error, strict pin schema comparison', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-g4-g5-g6-'));
  try {
    // G4a: oversized pins.json (> MAX_PINS_BYTES) rejected.
    const bigPins = path.join(tmp, 'big-pins.json');
    writeFileSync(bigPins, `${' '.repeat(MAX_PINS_BYTES + 16)}{}`);
    assert.throws(
      () => readRegularFileBoundedNoFollowOrNull(bigPins, MAX_PINS_BYTES),
      /oversized file/
    );

    // G4b: FIFO at pins.json rejected without blocking (POSIX).
    if (process.platform !== 'win32') {
      const fifoPath = path.join(tmp, 'fifo-pins.json');
      const mkfifoRes = spawnSync('mkfifo', [fifoPath], { encoding: 'utf8' });
      if (mkfifoRes.status === 0) {
        assert.throws(
          () => readRegularFileBoundedNoFollowOrNull(fifoPath, MAX_PINS_BYTES),
          /not a regular file|non-regular file/
        );
      }
    }

    // G5: partial write error leaves zero orphan .tmp files.
    const tmpDir = path.join(tmp, 'write-err');
    mkdirSync(tmpDir, { recursive: true });
    assert.throws(
      () =>
        writeTempFileExclusive(tmpDir, 'skills.v5', 'PAYLOAD', (fd) => {
          writeFileSync(fd, 'PARTIAL');
          const err = new Error('No space left on device');
          err.code = 'ENOSPC';
          throw err;
        }),
      /No space left on device/
    );
    assert.deepEqual(readdirSync(tmpDir), []);

    // G6: malformed builtAt object rejected; valid reordered keys compare equal.
    const hexA = 'a'.repeat(64);
    const hexB = 'b'.repeat(64);
    const rootB = `sha256-${hexB}`;
    const hexC = 'c'.repeat(64);
    const validPinsA = JSON.stringify({
      version: 1,
      scopes: {
        skills: {
          sha256: hexA,
          stateRoot: rootB,
          builtAt: '2026-12-18T13:07:38.781Z',
          sourceDigest: hexC,
        },
      },
      skipped: [{ path: '/tmp/missing', reason: 'missing-root' }],
    });
    const validPinsReordered = JSON.stringify({
      skipped: [{ reason: 'missing-root', path: '/tmp/missing' }],
      scopes: {
        skills: {
          sourceDigest: hexC,
          builtAt: '2026-12-19T00:00:00.000Z',
          stateRoot: rootB,
          sha256: hexA,
        },
      },
      version: 1,
    });
    const malformedBuiltAt = JSON.stringify({
      version: 1,
      scopes: {
        skills: {
          sha256: hexA,
          stateRoot: rootB,
          builtAt: { tampered: true },
          sourceDigest: hexC,
        },
      },
      skipped: [],
    });
    const parsedA = validateAndCanonicalizePins(validPinsA);
    const parsedB = validateAndCanonicalizePins(validPinsReordered);
    assert.ok(parsedA);
    assert.ok(parsedB);
    assert.equal(
      parsedA.canonicalWithoutBuiltAt,
      parsedB.canonicalWithoutBuiltAt
    );
    assert.equal(validateAndCanonicalizePins(malformedBuiltAt), null);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('query.mjs G7/G8: rejects null JSON-RPC envelope and oversized lines, handles fragmented final line', async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-g7-g8-'));
  try {
    const dummyCfg = path.join(tmp, 'cfg.json');
    writeFileSync(dummyCfg, '{}');

    // G7: mock MCP server emitting "null\n" must reject cleanly without TypeError.
    const nullServer = path.join(tmp, 'null-mcp.mjs');
    writeFileSync(nullServer, "process.stdout.write('null\\n');\n");
    await assert.rejects(
      () => runQuery({ configPath: dummyCfg, mcpBin: nullServer }),
      /invalid JSON-RPC envelope/
    );

    // G8a: mock MCP server emitting >1 KiB spaces must be rejected by bounded reader.
    const bigServer = path.join(tmp, 'big-mcp.mjs');
    writeFileSync(
      bigServer,
      "process.stdout.write(' '.repeat(4096) + '\\n');\n"
    );
    await assert.rejects(
      () =>
        runQuery({
          configPath: dummyCfg,
          mcpBin: bigServer,
          maxLineBytes: 1024,
        }),
      /exceeded maximum allowed size/
    );

    // G8b: fragmented final line without trailing newline is still delivered.
    const stream = new PassThrough();
    const lines = [];
    const errors = [];
    attachBoundedLineReader(stream, {
      maxBytes: 1024,
      onLine: (line) => lines.push(line),
      onError: (err) => errors.push(err),
    });
    const ended = new Promise((resolve) => stream.once('end', resolve));
    stream.write('{"jsonrpc":"2.0",');
    stream.end('"id":1,"result":{}}');
    await ended;
    assert.deepEqual(errors, []);
    assert.deepEqual(lines, ['{"jsonrpc":"2.0","id":1,"result":{}}']);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('build.mjs G1/Nit4: 3rd promotion failure rolls back cleanly, and rollback failure preserves backups and throws AggregateError', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-rollback-v15-'));
  try {
    const outDir = path.join(tmp, 'out');
    mkdirSync(outDir);
    const f1 = path.join(outDir, 'skills.v5');
    const f2 = path.join(outDir, 'pins.json');
    const f3 = path.join(outDir, 'export-report.json');
    writeFileSync(f1, 'old-1');
    writeFileSync(f2, 'old-2');
    writeFileSync(f3, 'old-3');

    // (a) Failure on 3rd promotion rolls back 1st and 2nd files cleanly.
    let callsA = 0;
    assert.throws(
      () =>
        promoteWithRollback(
          outDir,
          lstatSync(outDir),
          [
            { name: 'skills.v5', dest: f1, data: Buffer.from('new-1') },
            { name: 'pins.json', dest: f2, data: 'new-2' },
            { name: 'export-report.json', dest: f3, data: 'new-3' },
          ],
          (src, dest) => {
            callsA += 1;
            if (callsA === 3) throw new Error('disk full on 3rd rename');
            renameSync(src, dest);
          }
        ),
      /disk full on 3rd rename/
    );
    assert.equal(readFileSync(f1, 'utf8'), 'old-1');
    assert.equal(readFileSync(f2, 'utf8'), 'old-2');
    assert.equal(readFileSync(f3, 'utf8'), 'old-3');

    // (b) Failure during restoration preserves unrestored backups and throws AggregateError.
    let callsB = 0;
    let caughtError = null;
    try {
      promoteWithRollback(
        outDir,
        lstatSync(outDir),
        [
          { name: 'skills.v5', dest: f1, data: Buffer.from('new-1') },
          { name: 'pins.json', dest: f2, data: 'new-2' },
        ],
        (src, dest) => {
          callsB += 1;
          if (callsB === 2) throw new Error('rename 2 failed');
          renameSync(src, dest);
        },
        () => {
          throw new Error('rollback rename failed');
        }
      );
    } catch (err) {
      caughtError = err;
    }
    assert.ok(caughtError instanceof AggregateError);
    assert.equal(caughtError.errors.length, 2);
    assert.match(caughtError.message, /unrestored backups preserved in /);
    const match = /preserved in (.+)$/.exec(caughtError.message);
    assert.ok(match);
    const preservedBackupDir = match[1];
    assert.ok(existsSync(preservedBackupDir));
    const backupEntries = readdirSync(preservedBackupDir);
    assert.ok(backupEntries.some((n) => n.includes('bak-skills.v5')));

    // (c) Residual .gs1-stage-* directory is reported by ensureSafeExportDir (Claude Nit 3).
    assert.throws(
      () => ensureSafeExportDir(outDir),
      /Unexpected residual staging directory/
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('build.mjs G3: validateAndCanonicalizePins rejects impossible calendar dates, invalid digests, and invalid skipped entries', () => {
  const hexA = 'a'.repeat(64);
  const rootB = `sha256-${'b'.repeat(64)}`;
  const hexC = 'c'.repeat(64);
  const base = () => ({
    version: 1,
    scopes: {
      skills: {
        sha256: hexA,
        stateRoot: rootB,
        builtAt: '2026-12-18T13:07:38.781Z',
        sourceDigest: hexC,
      },
    },
    skipped: [],
  });

  // Impossible calendar date (Feb 30)
  const feb30 = base();
  feb30.scopes.skills.builtAt = '2026-02-30T00:00:00.000Z';
  assert.equal(validateAndCanonicalizePins(JSON.stringify(feb30)), null);

  // Invalid sha256 digest
  const badSha = base();
  badSha.scopes.skills.sha256 = 'not-a-sha256';
  assert.equal(validateAndCanonicalizePins(JSON.stringify(badSha)), null);

  // Invalid stateRoot format
  const badRoot = base();
  badRoot.scopes.skills.stateRoot = hexA;
  assert.equal(validateAndCanonicalizePins(JSON.stringify(badRoot)), null);

  // Invalid skipped entry (string instead of { path, reason })
  const badSkippedStr = base();
  badSkippedStr.skipped = ['some/path'];
  assert.equal(
    validateAndCanonicalizePins(JSON.stringify(badSkippedStr)),
    null
  );

  // Invalid skipped reason
  const badSkippedReason = base();
  badSkippedReason.skipped = [{ path: '/tmp/a', reason: 'unknown-reason' }];
  assert.equal(
    validateAndCanonicalizePins(JSON.stringify(badSkippedReason)),
    null
  );
});

test('build.mjs G4 & G6: custom --out records report-relative image path and matches pin SHA-256', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-custom-out-v15-'));
  try {
    const customOut = path.join(tmp, 'custom-export');
    const pubRoot = path.join(tmp, 'pub');
    mkdirSync(pubRoot);
    const res = spawnSync(
      process.execPath,
      [path.join(here, 'build.mjs'), '--out', customOut],
      {
        cwd: repo,
        env: { ...process.env, KNOLO_PACK_PUBLISHER: pubRoot },
        encoding: 'utf8',
      }
    );
    assert.equal(res.status, 0, res.stderr);
    const reportPath = path.join(customOut, 'export-report.json');
    const report = JSON.parse(readFileSync(reportPath, 'utf8'));
    const pins = JSON.parse(
      readFileSync(path.join(customOut, 'pins.json'), 'utf8')
    );
    assert.equal(report.images[0].path, 'skills.v5');
    const resolvedImage = path.resolve(
      path.dirname(reportPath),
      report.images[0].path
    );
    assert.ok(existsSync(resolvedImage));
    const actualSha = createHash('sha256')
      .update(readFileSync(resolvedImage))
      .digest('hex');
    assert.equal(actualSha, pins.scopes.skills.sha256);
    assert.equal(actualSha, report.images[0].sha256);

    // Also verify committed verification/skills.v5 matches committed pins.json
    const committedSha = createHash('sha256')
      .update(readFileSync(path.join(here, 'verification/skills.v5')))
      .digest('hex');
    const committedPins = JSON.parse(
      readFileSync(path.join(here, 'verification/pins.json'), 'utf8')
    );
    assert.equal(committedSha, committedPins.scopes.skills.sha256);
    assert.equal(actualSha, committedSha);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('query.mjs G2: strict JSON-RPC 2.0 and MCP initialize/hits validation with malformed and successful handshakes', async () => {
  // Unit checks on parseJsonRpcEnvelope
  for (const bad of [
    '{}',
    '{"id":1}',
    '{"jsonrpc":"1.0","id":1,"result":{}}',
    '{"jsonrpc":"2.0","id":1}',
    '{"jsonrpc":"2.0","id":1,"result":{},"error":{"code":-1,"message":"x"}}',
    '{"jsonrpc":"2.0","id":1,"error":{"code":"bad","message":"x"}}',
    '{"jsonrpc":"2.0","method":"notifications/progress","id":1}',
  ]) {
    assert.equal(parseJsonRpcEnvelope(bad).ok, false, bad);
  }
  const notif = parseJsonRpcEnvelope(
    '{"jsonrpc":"2.0","method":"notifications/message","params":{}}'
  );
  assert.equal(notif.ok, true);
  assert.equal(notif.kind, 'notification');

  const okResp = parseJsonRpcEnvelope('{"jsonrpc":"2.0","id":1,"result":{}}');
  assert.equal(okResp.ok, true);
  assert.equal(okResp.kind, 'response');

  // Unit checks on validateInitializeResult
  assert.throws(() => validateInitializeResult(null), /invalid result/);
  assert.throws(
    () =>
      validateInitializeResult({
        protocolVersion: '',
        capabilities: { tools: {} },
      }),
    /protocolVersion/
  );
  assert.throws(
    () =>
      validateInitializeResult({
        protocolVersion: '2025-03-26',
        capabilities: {},
      }),
    /tools capability/
  );

  // Integration checks with mock MCP servers
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-g2-mcp-'));
  try {
    const dummyCfg = path.join(tmp, 'cfg.json');
    writeFileSync(dummyCfg, '{}');

    // Malformed initialize (missing tools capability)
    const badInitServer = path.join(tmp, 'bad-init.mjs');
    writeFileSync(
      badInitServer,
      `import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-03-26', capabilities: {} } }) + '\\n');
  }
});`
    );
    await assert.rejects(
      () => runQuery({ configPath: dummyCfg, mcpBin: badInitServer }),
      /tools capability/
    );

    // Malformed hits (non-object hit)
    const badHitsServer = path.join(tmp, 'bad-hits.mjs');
    writeFileSync(
      badHitsServer,
      `import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } } }) + '\\n');
  } else if (msg.method === 'tools/call') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { structuredContent: { hits: ['bad-hit'], receipts: [{ receiptId: 'qr_0123456789abcdef01234567' }] } } }) + '\\n');
  }
});`
    );
    await assert.rejects(
      () => runQuery({ configPath: dummyCfg, mcpBin: badHitsServer }),
      /invalid hits/
    );

    // Successful handshake with server notification + valid hits
    const goodServer = path.join(tmp, 'good-mcp.mjs');
    writeFileSync(
      goodServer,
      `import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/message', params: { level: 'info' } }) + '\\n');
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } } }) + '\\n');
  } else if (msg.method === 'tools/call') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { structuredContent: { version: 1, hits: [{ imageId: 'skills', objectId: 'obj-1', kind: 'doc', excerpt: 'SSCC-18 check digit', start: 0, end: 19, stateRoot: 'sha256-0000', planRoot: 'sha256-1111', resultRoot: 'sha256-2222', receiptId: 'qr_0123456789abcdef01234567', match: 'all' }], receipts: [{ imageId: 'skills', receiptId: 'qr_0123456789abcdef01234567', stateRoot: 'sha256-0000', planRoot: 'sha256-1111', resultRoot: 'sha256-2222', match: 'all' }] } } }) + '\\n');
  }
});`
    );
    const okResult = await runQuery({
      configPath: dummyCfg,
      mcpBin: goodServer,
      query: 'SSCC check digit',
    });
    assert.equal(okResult.receiptId, 'qr_0123456789abcdef01234567');
    assert.equal(okResult.hitCount, 1);
    assert.deepEqual(okResult.paths, ['obj-1']);
    assert.equal(okResult.imageId, 'skills');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('verification G6: knolo receipt verify and cite match committed artifacts', () => {
  const cliBin = path.join(repo, 'packages/cli/bin/knolo.mjs');
  const receiptPath = path.join(here, 'verification/search.receipt.json');
  const packPath = path.join(here, 'verification/skills.v5');
  const policyPath = path.join(here, 'verification/policy.json');

  const verifyRes = spawnSync(
    process.execPath,
    [
      cliBin,
      'receipt',
      'verify',
      receiptPath,
      '--pack',
      packPath,
      '--policy',
      policyPath,
    ],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.equal(verifyRes.status, 0, verifyRes.stderr);
  const expectedVerify = JSON.parse(
    readFileSync(path.join(here, 'verification/search.verify.json'), 'utf8')
  );
  assert.deepEqual(JSON.parse(verifyRes.stdout), expectedVerify);

  const citeRes = spawnSync(
    process.execPath,
    [
      cliBin,
      'receipt',
      'cite',
      receiptPath,
      '--pack',
      packPath,
      '--policy',
      policyPath,
    ],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.equal(citeRes.status, 0, citeRes.stderr);
  const expectedCite = readFileSync(
    path.join(here, 'verification/verified-answer.json'),
    'utf8'
  );
  assert.equal(citeRes.stdout, expectedCite);
});

test('runQuery attributes receipts by imageId and rejects ambiguous multi-image responses (v16 Major 1)', async () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'gs1-query-multi-'));
  try {
    const dummyCfg = path.join(tmp, 'mcp.json');
    writeFileSync(dummyCfg, '{}');
    const multiServer = path.join(tmp, 'multi-mcp.mjs');
    writeFileSync(
      multiServer,
      `import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } } }) + '\\n');
  } else if (msg.method === 'tools/call') {
    const requested = msg.params?.arguments?.imageIds;
    const allReceipts = [
      { imageId: 'other-pack', receiptId: 'qr_aaaaaaaaaaaaaaaaaaaaaaaa', stateRoot: 'sha256-a', planRoot: 'sha256-b', resultRoot: 'sha256-c', match: 'all' },
      { imageId: 'gs1-skills', receiptId: 'qr_bbbbbbbbbbbbbbbbbbbbbbbb', stateRoot: 'sha256-d', planRoot: 'sha256-e', resultRoot: 'sha256-f', match: 'all' },
    ];
    const allHits = [
      { imageId: 'other-pack', objectId: 'other-1', kind: 'doc', excerpt: 'unrelated', start: 0, end: 9, stateRoot: 'sha256-a', planRoot: 'sha256-b', resultRoot: 'sha256-c', receiptId: 'qr_aaaaaaaaaaaaaaaaaaaaaaaa', match: 'all' },
      { imageId: 'gs1-skills', objectId: 'gs1-1', kind: 'doc', excerpt: 'SSCC-18', start: 0, end: 7, stateRoot: 'sha256-d', planRoot: 'sha256-e', resultRoot: 'sha256-f', receiptId: 'qr_bbbbbbbbbbbbbbbbbbbbbbbb', match: 'all' },
    ];
    const receipts = Array.isArray(requested)
      ? allReceipts.filter((r) => requested.includes(r.imageId))
      : allReceipts;
    const hits = Array.isArray(requested)
      ? allHits.filter((h) => requested.includes(h.imageId))
      : allHits;
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { structuredContent: { version: 1, hits, receipts } } }) + '\\n');
  }
});`
    );

    await assert.rejects(
      () =>
        runQuery({
          configPath: dummyCfg,
          mcpBin: multiServer,
          query: 'SSCC check digit',
        }),
      /Ambiguous MCP search response across multiple mounted images/
    );

    const targeted = await runQuery({
      configPath: dummyCfg,
      mcpBin: multiServer,
      query: 'SSCC check digit',
      imageId: 'gs1-skills',
    });
    assert.equal(targeted.imageId, 'gs1-skills');
    assert.equal(targeted.receiptId, 'qr_bbbbbbbbbbbbbbbbbbbbbbbb');
    assert.deepEqual(targeted.objectIds, ['gs1-1']);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
