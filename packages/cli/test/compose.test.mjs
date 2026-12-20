import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, webcrypto } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { authorityKeyringRootV1, createKnowledgeImageV5 } from '../../core/dist/index.js';

const cliPath = path.resolve(process.cwd(), 'bin/knolo.mjs');
const encoder = new TextEncoder();

function run(args, cwd) {
  const result = spawnSync(process.execPath, [cliPath, ...args], { cwd, encoding: 'utf8' });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

test('compose and attest help state the limits', () => {
  const root = run(['help'], process.cwd());
  assert.equal(root.status, 0);
  assert.match(root.stdout, /compose/);
  assert.match(root.stdout, /attest/);
  const help = run(['compose', '--help'], process.cwd());
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /does not mean SATISFIED/);
  assert.match(help.stdout, /Hub attested: true/);
  assert.doesNotMatch(help.stdout, /Claim proven/);
  assert.doesNotMatch(help.stdout, /Claim false/);
  const attest = run(['attest', '--help'], process.cwd());
  assert.match(attest.stdout, /does not mean the claim is true or false/);
  assert.doesNotMatch(attest.stdout, /Claim proven/);
});

test('compose create, verify, attest, and refuse overwrite', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-'));
  try {
    const alpha = createKnowledgeImageV5({
      actor: 'cli-alpha',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('Alpha demo sentence for composition.'), meta: { source: 'alpha.txt' } }],
    });
    const beta = createKnowledgeImageV5({
      actor: 'cli-beta',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('Beta demo sentence for composition.'), meta: { source: 'beta.txt' } }],
    });
    writeFileSync(path.join(dir, 'alpha.knolo'), alpha.bytes);
    writeFileSync(path.join(dir, 'beta.knolo'), beta.bytes);
    writeFileSync(path.join(dir, 'members.json'), `${JSON.stringify({
      format: 'composition-members-1',
      version: 1,
      members: [
        { alias: 'beta', kind: 'v5-image', path: 'beta.knolo' },
      ],
    }, null, 2)}\n`);
    const created = run(['compose', 'create', '--members', 'members.json', '--out', 'composition', '--host', 'alpha.knolo'], dir);
    assert.equal(created.status, 0, created.stderr || created.stdout);
    assert.match(created.stdout, /sha256-/);
    const again = run(['compose', 'create', '--members', 'members.json', '--out', 'composition', '--host', 'alpha.knolo'], dir);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /Refusing to overwrite/);
    const verified = run(['compose', 'verify', 'composition'], dir);
    assert.equal(verified.status, 0, verified.stderr || verified.stdout);
    assert.equal(verified.stdout.trim(), 'VERIFIED');
    const record = JSON.parse(readFileSync(path.join(dir, 'composition/composition.json'), 'utf8'));
    assert.equal(record.format, 'composition-record-1');
    assert.equal(record.host.stateRoot, alpha.stateRoot);
    const query = run(['compose', 'query', '--composition', 'composition', '--eql', 'FROM chunk SEARCH "demo" LIMIT 5', '--json'], dir);
    assert.equal(query.status, 0, query.stderr || query.stdout);
    const queried = JSON.parse(query.stdout);
    assert.equal(queried.results.find((row) => row.alias === 'beta').status, 'queried');
    const attested = run(['attest', 'create', '--composition', 'composition', '--subject', 'composition', '--statement', 'cited', '--out', 'composition/attestation.json'], dir);
    assert.equal(attested.status, 0, attested.stderr || attested.stdout);
    const attestVerified = run(['attest', 'verify', 'composition/attestation.json', '--composition', 'composition'], dir);
    assert.equal(attestVerified.status, 0, attestVerified.stderr);
    assert.equal(attestVerified.stdout.trim(), 'VERIFIED');
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const privateKey = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
    const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64');
    writeFileSync(path.join(dir, 'key.json'), `${JSON.stringify({ principal: 'cli', keyId: 'key-1', publicKey, privateKey }, null, 2)}\n`);
    const signedOut = path.join(dir, 'signed.json');
    const signed = run(['attest', 'create', '--composition', 'composition', '--subject', 'composition', '--statement', 'mount', '--out', 'signed.json', '--sign-key', 'key.json', '--issued-at', '1700000000000', '--expires-at', '1800000000000'], dir);
    assert.equal(signed.status, 0, signed.stderr || signed.stdout);
    const good = run(['verify-attestation', 'signed.json', '--public-key', 'key.json', '--now', '1700000001000'], dir);
    assert.equal(good.status, 0, good.stderr || good.stdout);
    assert.equal(good.stdout.trim(), 'VERIFIED');
    const expired = run(['verify-attestation', 'signed.json', '--public-key', 'key.json', '--now', '1800000000000'], dir);
    assert.equal(expired.status, 1);
    assert.match(expired.stdout, /ATTESTATION_EXPIRED/);
    const { signature: _signature, ...unsignedRecord } = JSON.parse(readFileSync(signedOut, 'utf8'));
    writeFileSync(path.join(dir, 'unsigned.json'), `${JSON.stringify(unsignedRecord, null, 2)}\n`);
    for (const command of [['verify-attestation'], ['attest', 'verify']]) {
      const unsigned = run([...command, 'unsigned.json', '--public-key', 'key.json', '--now', '1700000001000'], dir);
      assert.equal(unsigned.status, 1, unsigned.stdout);
      assert.equal(unsigned.stdout.trim(), 'ATTESTATION_UNSIGNED');
    }
    const unsignedContent = run(['verify-attestation', 'unsigned.json', '--public-key', 'key.json', '--content-only'], dir);
    assert.equal(unsignedContent.status, 0, unsignedContent.stderr || unsignedContent.stdout);
    assert.equal(unsignedContent.stdout.trim(), 'VERIFIED');
    const tampered = JSON.parse(readFileSync(signedOut, 'utf8'));
    const raw = Buffer.from(tampered.signature.signature, 'base64');
    raw[0] ^= 1;
    tampered.signature.signature = raw.toString('base64');
    writeFileSync(signedOut, `${JSON.stringify(tampered, null, 2)}\n`);
    const bad = run(['verify-attestation', 'signed.json', '--public-key', 'key.json', '--now', '1700000001000'], dir);
    assert.equal(bad.status, 1);
    assert.match(bad.stdout, /ATTESTATION_MISMATCH/);
    const content = run(['verify-attestation', 'signed.json', '--content-only'], dir);
    assert.equal(content.status, 0, content.stderr || content.stdout);
    assert.equal(content.stdout.trim(), 'VERIFIED content-only');
    const member = path.join(dir, 'composition/members/beta.knolo');
    const bytes = readFileSync(member);
    bytes[bytes.length - 1] ^= 1;
    writeFileSync(member, bytes);
    const mismatch = run(['compose', 'verify', 'composition'], dir);
    assert.equal(mismatch.status, 1);
    assert.match(mismatch.stdout, /COMPOSITION_DIGEST_MISMATCH/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('excerpt bytes, composition roots, and keyring roots fail closed', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-codex-'));
  try {
    const beta = createKnowledgeImageV5({
      actor: 'cli-excerpt',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('Excerpt sentence for the bundled quote.'), meta: { source: 'beta.txt' } }],
    });
    writeFileSync(path.join(dir, 'beta.knolo'), beta.bytes);
    const excerpt = run(['compose', 'excerpt', '--image', 'beta.knolo', '--object', beta.objects[0].id, '--out', 'excerpt.json'], dir);
    assert.equal(excerpt.status, 0, excerpt.stderr || excerpt.stdout);
    writeFileSync(path.join(dir, 'members.json'), `${JSON.stringify({
      format: 'composition-members-1',
      version: 1,
      members: [{ alias: 'quote', kind: 'excerpt', path: 'excerpt.json', parent: 'beta.knolo' }],
    }, null, 2)}\n`);
    const created = run(['compose', 'create', '--members', 'members.json', '--out', 'bundle'], dir);
    assert.equal(created.status, 0, created.stderr || created.stdout);
    const verified = run(['compose', 'verify', 'bundle'], dir);
    assert.equal(verified.status, 0, verified.stderr || verified.stdout);
    const excerptPath = path.join(dir, 'bundle/excerpts/quote.json');
    const originalExcerpt = readFileSync(excerptPath);
    const excerptRecord = JSON.parse(originalExcerpt.toString('utf8'));
    excerptRecord.objects[0].kind = 'source';
    const tampered = Buffer.from(`${JSON.stringify(excerptRecord, null, 2)}\n`);
    writeFileSync(excerptPath, tampered);
    const bundlePath = path.join(dir, 'bundle/bundle.json');
    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    const file = bundle.files.find((item) => item.path === 'excerpts/quote.json');
    file.sha256 = `sha256-${createHash('sha256').update(tampered).digest('hex')}`;
    writeFileSync(bundlePath, `${JSON.stringify(bundle, null, 2)}\n`);
    const mismatch = run(['compose', 'verify', 'bundle'], dir);
    assert.equal(mismatch.status, 1);
    assert.match(mismatch.stdout, /EXCERPT_INCLUSION_MISMATCH/);
    writeFileSync(excerptPath, originalExcerpt);
    file.sha256 = `sha256-${createHash('sha256').update(originalExcerpt).digest('hex')}`;
    writeFileSync(bundlePath, `${JSON.stringify(bundle, null, 2)}\n`);
    const attested = run(['attest', 'create', '--composition', 'bundle', '--subject', 'composition', '--statement', 'cited', '--out', 'cited.json'], dir);
    assert.equal(attested.status, 0, attested.stderr || attested.stdout);
    const recordPath = path.join(dir, 'bundle/composition.json');
    const record = JSON.parse(readFileSync(recordPath, 'utf8'));
    record.availability = 'digest';
    writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
    const stale = run(['attest', 'verify', 'cited.json', '--composition', 'bundle'], dir);
    assert.equal(stale.status, 1);
    assert.match(stale.stdout, /COMPOSITION_ROOT_MISMATCH/);
    record.availability = 'material';
    writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
    const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const privateKey = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
    const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64');
    writeFileSync(path.join(dir, 'key.json'), `${JSON.stringify({ principal: 'cli', keyId: 'key-1', publicKey, privateKey }, null, 2)}\n`);
    const revokedAt = 1700000000500;
    const keyring = {
      version: 1,
      sequence: 0,
      rotations: [],
      keys: [{ version: 1, principal: 'cli', keyId: 'key-1', algorithm: 'Ed25519', publicKey, revokedAt }],
    };
    writeFileSync(path.join(dir, 'keyring.json'), `${JSON.stringify(keyring, null, 2)}\n`);
    const signed = run(['attest', 'create', '--composition', 'bundle', '--subject', 'composition', '--statement', 'mount', '--out', 'signed.json', '--sign-key', 'key.json', '--keyring', 'keyring.json', '--issued-at', '1700000000000', '--expires-at', '1800000000000'], dir);
    assert.equal(signed.status, 0, signed.stderr || signed.stdout);
    const signedRecord = JSON.parse(readFileSync(path.join(dir, 'signed.json'), 'utf8'));
    const expectedRoot = authorityKeyringRootV1({
      version: 1,
      sequence: 0,
      rotations: [],
      keys: [{ version: 1, principal: 'cli', keyId: 'key-1', algorithm: 'Ed25519', publicKey: Buffer.from(publicKey, 'base64'), revokedAt }],
    });
    assert.equal(signedRecord.signature.keyringRoot, expectedRoot);
    const good = run(['verify-attestation', 'signed.json', '--keyring', 'keyring.json', '--now', '1700000000400'], dir);
    assert.equal(good.status, 0, good.stderr || good.stdout);
    const revoked = run(['verify-attestation', 'signed.json', '--keyring', 'keyring.json', '--now', String(revokedAt)], dir);
    assert.equal(revoked.status, 1);
    assert.match(revoked.stdout, /ATTESTATION_KEY_MISMATCH/);
    const unsignedOnly = run(['verify-attestation', 'cited.json', '--keyring', 'keyring.json', '--now', '1700000000400'], dir);
    assert.equal(unsignedOnly.status, 1, unsignedOnly.stdout);
    assert.equal(unsignedOnly.stdout.trim(), 'ATTESTATION_UNSIGNED');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('compose verify supports directory --member overrides and checks nested composition bundle digests', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-override-'));
  try {
    const host = createKnowledgeImageV5({
      actor: 'cli-host',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('Host sentence for nested composition.'), meta: { source: 'host.txt' } }],
    });
    const leaf = createKnowledgeImageV5({
      actor: 'cli-leaf',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('Leaf sentence for nested composition.'), meta: { source: 'leaf.txt' } }],
    });
    writeFileSync(path.join(dir, 'host.knolo'), host.bytes);
    writeFileSync(path.join(dir, 'leaf.knolo'), leaf.bytes);
    writeFileSync(path.join(dir, 'child-members.json'), `${JSON.stringify({
      format: 'composition-members-1',
      version: 1,
      members: [{ alias: 'leaf', kind: 'v5-image', path: 'leaf.knolo' }],
    }, null, 2)}\n`);
    const childCreated = run(['compose', 'create', '--members', 'child-members.json', '--out', 'child', '--host', 'host.knolo', '--availability', 'digest'], dir);
    assert.equal(childCreated.status, 0, childCreated.stderr || childCreated.stdout);

    const domainDir = path.resolve(process.cwd(), '../../domains/contracts');
    writeFileSync(path.join(dir, 'parent-members.json'), `${JSON.stringify({
      format: 'composition-members-1',
      version: 1,
      members: [
        { alias: 'child', kind: 'composition', path: 'child' },
        { alias: 'rules', kind: 'domain-pack', path: domainDir },
      ],
    }, null, 2)}\n`);
    const parentCreated = run(['compose', 'create', '--members', 'parent-members.json', '--out', 'parent'], dir);
    assert.equal(parentCreated.status, 0, parentCreated.stderr || parentCreated.stdout);

    const overrideVerified = run([
      'compose',
      'verify',
      'parent',
      '--member',
      'child=child',
      '--member',
      `rules=${domainDir}`,
    ], dir);
    assert.equal(overrideVerified.status, 0, overrideVerified.stderr || overrideVerified.stdout);
    assert.equal(overrideVerified.stdout.trim(), 'VERIFIED');

    const nestedRecordPath = path.join(dir, 'parent/members/child/composition.json');
    const nestedRecord = readFileSync(nestedRecordPath, 'utf8');
    writeFileSync(nestedRecordPath, `${nestedRecord} `);
    const tamperedNested = run(['compose', 'verify', 'parent'], dir);
    assert.equal(tamperedNested.status, 1);
    assert.match(tamperedNested.stdout, /COMPOSITION_DIGEST_MISMATCH/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('compose/attest reject empty flag values and malformed timestamps instead of failing open', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-flags-'));
  try {
    const encoder = new TextEncoder();
    const host = createKnowledgeImageV5({
      actor: 'cli-host',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('Host sentence.'), meta: { source: 'host.txt' } }],
    });
    writeFileSync(path.join(dir, 'host.knolo'), host.bytes);
    writeFileSync(path.join(dir, 'members.json'), `${JSON.stringify({
      format: 'composition-members-1',
      version: 1,
      members: [{ alias: 'host-copy', kind: 'v5-image', path: 'host.knolo' }],
    }, null, 2)}\n`);
    assert.equal(run(['compose', 'create', '--members', 'members.json', '--out', 'composition'], dir).status, 0);

    const unsigned = run([
      'attest',
      'create',
      '--composition',
      'composition',
      '--subject',
      'composition',
      '--statement',
      'mount',
      '--out',
      'unsigned.json',
    ], dir);
    assert.equal(unsigned.status, 0, unsigned.stderr || unsigned.stdout);

    // Empty flag values must fail closed instead of skipping key/composition verification.
    for (const badArgs of [
      ['verify-attestation', 'unsigned.json', '--public-key', ''],
      ['verify-attestation', 'unsigned.json', '--keyring', ''],
      ['attest', 'verify', 'unsigned.json', '--composition', ''],
    ]) {
      const res = run(badArgs, dir);
      assert.equal(res.status, 1, badArgs.join(' '));
      assert.match(res.stderr, /Missing value for --/);
    }

    const pair = await webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
    const privateKey = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
    const publicKey = Buffer.from(await webcrypto.subtle.exportKey('raw', pair.publicKey)).toString('base64');
    writeFileSync(path.join(dir, 'key.json'), `${JSON.stringify({
      principal: 'knolo:test',
      keyId: 'key-1',
      privateKey,
      publicKey,
    }, null, 2)}\n`);

    const badSign = run([
      'attest',
      'create',
      '--composition',
      'composition',
      '--subject',
      'composition',
      '--statement',
      'mount',
      '--out',
      'bad-ts.json',
      '--sign-key',
      'key.json',
      '--issued-at',
      '   ',
      '--expires-at',
      '1800000000000',
    ], dir);
    assert.equal(badSign.status, 1);
    assert.equal(existsSync(path.join(dir, 'bad-ts.json')), false);

    const signed = run([
      'attest',
      'create',
      '--composition',
      'composition',
      '--subject',
      'composition',
      '--statement',
      'mount',
      '--out',
      'signed.json',
      '--sign-key',
      'key.json',
      '--issued-at',
      '1700000000000',
      '--expires-at',
      '1800000000000',
    ], dir);
    assert.equal(signed.status, 0, signed.stderr || signed.stdout);

    for (const badNow of ['   ', '0x10', '1e12', '-1', '1700000000000.5']) {
      const res = run(['verify-attestation', 'signed.json', '--public-key', 'key.json', '--now', badNow], dir);
      assert.equal(res.status, 1, `bad --now=${badNow}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('compose and attest reject unknown, cross-subcommand, duplicate, and stray arguments', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-strict-'));
  try {
    const unknownCases = [
      ['compose', 'create', '--members', 'm.json', '--out', 'out', '--unknown', '1'],
      ['compose', 'create', '--members', 'm.json', '--out', 'out', '--__proto__', 'polluted'],
      ['compose', 'verify', 'comp', '-q'],
      ['attest', 'verify', 'att.json', '--bogus', '1'],
      ['verify-attestation', 'att.json', '-x'],
    ];
    for (const args of unknownCases) {
      const res = run(args, dir);
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, /Unknown flag /, args.join(' '));
    }

    const crossCases = [
      ['compose', 'create', '--members', 'm.json', '--out', 'out', '--require-material'],
      ['compose', 'verify', 'comp', '--json'],
      ['compose', 'verify', 'comp', '--out', 'ignored'],
      ['compose', 'excerpt', '--image', 'a.knolo', '--object', 'o1', '--out', 'e.json', '--json'],
      ['compose', 'query', '--composition', 'comp', '--out', 'ignored'],
      ['attest', 'create', '--composition', 'comp', '--subject', 'composition', '--statement', 'mount', '--out', 'a.json', '--content-only'],
      ['attest', 'verify', 'a.json', '--out', 'ignored'],
      ['verify-attestation', 'a.json', '--statement', 'mount'],
    ];
    for (const args of crossCases) {
      const res = run(args, dir);
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, /Unknown flag --.+ for /, args.join(' '));
    }

    const dupCases = [
      ['compose', 'create', '--members', 'm.json', '--out', 'a', '--out', 'b'],
      ['compose', 'verify', 'comp', '--host', 'a.knolo', '--host', 'b.knolo'],
      ['compose', 'excerpt', '--image', 'a.knolo', '--image', 'b.knolo', '--object', 'o1', '--out', 'e.json'],
      ['compose', 'query', '--composition', 'c1', '--composition', 'c2'],
      ['attest', 'create', '--composition', 'c', '--subject', 'composition', '--statement', 'mount', '--statement', 'used', '--out', 'a.json'],
      ['verify-attestation', 'a.json', '--now', '100', '--now', '200'],
    ];
    for (const args of dupCases) {
      const res = run(args, dir);
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, /Duplicate flag --/, args.join(' '));
    }

    const strayPosCases = [
      ['compose', 'create', 'extra', '--members', 'm.json', '--out', 'out'],
      ['compose', 'verify', 'comp1', 'comp2'],
      ['compose', 'excerpt', 'extra', '--image', 'a.knolo', '--object', 'o1', '--out', 'e.json'],
      ['compose', 'query', 'extra', '--composition', 'comp'],
      ['attest', 'create', 'extra', '--composition', 'comp', '--subject', 'composition', '--statement', 'mount', '--out', 'a.json'],
      ['attest', 'verify', 'a1.json', 'a2.json'],
      ['verify-attestation', 'a1.json', 'a2.json'],
    ];
    for (const args of strayPosCases) {
      const res = run(args, dir);
      assert.equal(res.status, 1, args.join(' '));
      assert.match(res.stderr, /Unexpected argument/, args.join(' '));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('compose create records digest-only host roots without --host and keeps --host digest bundles unbundled', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-compose-digest-host-'));
  try {
    const host = createKnowledgeImageV5({
      actor: 'cli-host',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('Host sentence for digest-only composition.'), meta: { source: 'host.txt' } }],
    });
    const beta = createKnowledgeImageV5({
      actor: 'cli-beta',
      sequence: 1,
      objects: [{ kind: 'chunk', bytes: encoder.encode('Beta sentence for digest-only composition.'), meta: { source: 'beta.txt' } }],
    });
    const betaSha = `sha256-${createHash('sha256').update(beta.bytes).digest('hex')}`;
    const knowledgeRoot = `sha256-${'ab'.repeat(32)}`;
    writeFileSync(path.join(dir, 'host.knolo'), host.bytes);
    writeFileSync(path.join(dir, 'beta.knolo'), beta.bytes);
    writeFileSync(path.join(dir, 'members.json'), `${JSON.stringify({
      format: 'composition-members-1',
      version: 1,
      members: [{
        alias: 'beta',
        kind: 'v5-image',
        stateRoot: beta.stateRoot,
        objectRoot: beta.commit.objectRoot,
        commitDigest: beta.commitDigest,
        sha256: betaSha,
      }],
    }, null, 2)}\n`);

    await t.test('records all three host digests and optional --host-knowledge-root without bundling host.knolo', () => {
      const withKnowledgeRoot = run([
        'compose', 'create',
        '--members', 'members.json',
        '--out', 'digest-comp-with-kr',
        '--availability', 'digest',
        '--host-state-root', host.stateRoot,
        '--host-object-root', host.commit.objectRoot,
        '--host-commit-digest', host.commitDigest,
        '--host-knowledge-root', knowledgeRoot,
      ], dir);
      assert.equal(withKnowledgeRoot.status, 0, withKnowledgeRoot.stderr || withKnowledgeRoot.stdout);

      const recordWithKr = JSON.parse(readFileSync(path.join(dir, 'digest-comp-with-kr/composition.json'), 'utf8'));
      assert.deepEqual(recordWithKr.host, {
        kind: 'v5-image',
        stateRoot: host.stateRoot,
        objectRoot: host.commit.objectRoot,
        commitDigest: host.commitDigest,
        knowledgeRoot,
      });
      assert.equal(existsSync(path.join(dir, 'digest-comp-with-kr/host.knolo')), false);
      const bundleWithKr = JSON.parse(readFileSync(path.join(dir, 'digest-comp-with-kr/bundle.json'), 'utf8'));
      assert.equal(bundleWithKr.host, undefined);

      const digestVerified = run(['compose', 'verify', 'digest-comp-with-kr'], dir);
      assert.equal(digestVerified.status, 0, digestVerified.stderr || digestVerified.stdout);
      assert.equal(digestVerified.stdout.trim(), 'VERIFIED digest-bound');

      const materialVerified = run([
        'compose', 'verify', 'digest-comp-with-kr',
        '--host', 'host.knolo',
        '--member', 'beta=beta.knolo',
        '--require-material',
      ], dir);
      assert.equal(materialVerified.status, 0, materialVerified.stderr || materialVerified.stdout);
      assert.equal(materialVerified.stdout.trim(), 'VERIFIED digest-bound');

      const wrongHost = run([
        'compose', 'verify', 'digest-comp-with-kr',
        '--host', 'beta.knolo',
        '--member', 'beta=beta.knolo',
        '--require-material',
      ], dir);
      assert.equal(wrongHost.status, 1);
      assert.match(wrongHost.stdout, /COMPOSITION_DIGEST_MISMATCH/);
    });

    await t.test('records all three host digests without --host-knowledge-root and without bundling host.knolo', () => {
      const withoutKnowledgeRoot = run([
        'compose', 'create',
        '--members', 'members.json',
        '--out', 'digest-comp-no-kr',
        '--availability', 'digest',
        '--host-state-root', host.stateRoot,
        '--host-object-root', host.commit.objectRoot,
        '--host-commit-digest', host.commitDigest,
      ], dir);
      assert.equal(withoutKnowledgeRoot.status, 0, withoutKnowledgeRoot.stderr || withoutKnowledgeRoot.stdout);

      const recordNoKr = JSON.parse(readFileSync(path.join(dir, 'digest-comp-no-kr/composition.json'), 'utf8'));
      assert.deepEqual(recordNoKr.host, {
        kind: 'v5-image',
        stateRoot: host.stateRoot,
        objectRoot: host.commit.objectRoot,
        commitDigest: host.commitDigest,
      });
      assert.equal(existsSync(path.join(dir, 'digest-comp-no-kr/host.knolo')), false);
      const bundleNoKr = JSON.parse(readFileSync(path.join(dir, 'digest-comp-no-kr/bundle.json'), 'utf8'));
      assert.equal(bundleNoKr.host, undefined);

      const noKrVerified = run(['compose', 'verify', 'digest-comp-no-kr'], dir);
      assert.equal(noKrVerified.status, 0, noKrVerified.stderr || noKrVerified.stdout);
      assert.equal(noKrVerified.stdout.trim(), 'VERIFIED digest-bound');
    });

    await t.test('keeps host.knolo unbundled when --host is combined with all three host digests', () => {
      const withHostAndDigests = run([
        'compose', 'create',
        '--members', 'members.json',
        '--out', 'digest-comp-with-host',
        '--availability', 'digest',
        '--host', 'host.knolo',
        '--host-state-root', host.stateRoot,
        '--host-object-root', host.commit.objectRoot,
        '--host-commit-digest', host.commitDigest,
      ], dir);
      assert.equal(withHostAndDigests.status, 0, withHostAndDigests.stderr || withHostAndDigests.stdout);

      const recordWithHost = JSON.parse(readFileSync(path.join(dir, 'digest-comp-with-host/composition.json'), 'utf8'));
      assert.deepEqual(recordWithHost.host, {
        kind: 'v5-image',
        stateRoot: host.stateRoot,
        objectRoot: host.commit.objectRoot,
        commitDigest: host.commitDigest,
      });
      assert.equal(existsSync(path.join(dir, 'digest-comp-with-host/host.knolo')), false);
      const bundleWithHost = JSON.parse(readFileSync(path.join(dir, 'digest-comp-with-host/bundle.json'), 'utf8'));
      assert.equal(bundleWithHost.host, undefined);

      const withHostVerified = run(['compose', 'verify', 'digest-comp-with-host'], dir);
      assert.equal(withHostVerified.status, 0, withHostVerified.stderr || withHostVerified.stdout);
      assert.equal(withHostVerified.stdout.trim(), 'VERIFIED digest-bound');
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
