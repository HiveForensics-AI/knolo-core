import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  isPrivateOrLocalIp,
  runHubPublish,
} from '../bin/registry/commands.mjs';
import { saveCredentials } from '../bin/registry/credentials.mjs';

test('isPrivateOrLocalIp blocks NAT64, IPv4-compatible/translated, 6to4, Teredo, site-local, multicast, discard, documentation, and zone-qualified IPv6 addresses', () => {
  for (const blocked of [
    '64:ff9b::169.254.169.254',
    '[64:ff9b::a9fe:a9fe]',
    '64:ff9b::127.0.0.1',
    '64:ff9b:1::127.0.0.1',
    '::127.0.0.1',
    '[::7f00:1]',
    '::ffff:0:127.0.0.1',
    '[::ffff:0:a9fe:a9fe]',
    '2002:7f00:0001::',
    '2002:a9fe:a9fe::1',
    '2001:0::1',
    '2001:db8::1',
    'fec0::1',
    'ff02::1',
    '100::1',
    'fe80::1%eth0',
    '2606:4700:4700::1111%eth0',
    '[2606:4700:4700::1111%25eth0]',
    '[::ffff:169.254.169.254]',
  ]) {
    assert.equal(
      isPrivateOrLocalIp(blocked),
      true,
      `expected ${blocked} to be treated as private/local`
    );
  }

  for (const allowed of [
    '2606:4700:4700::1111',
    '[2001:4860:4860::8888]',
    '::ffff:8.8.8.8',
    '8.8.8.8',
    'public.blob.vercel-storage.com',
  ]) {
    assert.equal(
      isPrivateOrLocalIp(allowed),
      false,
      `expected ${allowed} to be allowed`
    );
  }
});

async function setupPublishFixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'knolo-w7-pub-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const packBytes = Buffer.from('plain-test-pack-bytes', 'utf8');
  const packFile = path.join(dir, 'sample.knolo');
  writeFileSync(packFile, packBytes);
  const sha256 = createHash('sha256').update(packBytes).digest('hex');
  await saveCredentials({
    registry: 'https://hub.example.test',
    token: 'kno_test_token',
    homeDir: dir,
    env: {},
  });
  return { dir, packFile, sha256 };
}

test('runHubPublish rejects NAT64, IPv4-compatible, IPv4-translated, 6to4, site-local, and multicast upload grant URLs', async (t) => {
  const { dir, packFile, sha256 } = await setupPublishFixture(t);
  for (const putUrl of [
    'https://[64:ff9b::169.254.169.254]/upload',
    'https://[64:ff9b::127.0.0.1]/upload',
    'https://[::127.0.0.1]/upload',
    'https://[::ffff:0:127.0.0.1]/upload',
    'https://[2002:7f00:0001::]/upload',
    'https://[fec0::1]/upload',
    'https://[ff02::1]/upload',
    'https://[100::1]/upload',
  ]) {
    let putCalled = false;
    const fetchImpl = async (url, init) => {
      const target = String(url);
      if (target.endsWith('/api/v1/account')) {
        return new Response(JSON.stringify({ publisherHandle: 'acme' }), {
          status: 200,
        });
      }
      if (target.endsWith('/api/upload/token')) {
        return new Response(
          JSON.stringify({
            upload: { url: putUrl, pathname: `sha256/${sha256}.knolo` },
          }),
          { status: 200 }
        );
      }
      if (init?.method === 'PUT') {
        putCalled = true;
      }
      throw new Error(`Unexpected fetch to ${target}`);
    };

    await assert.rejects(
      () =>
        runHubPublish(
          [
            packFile,
            '--slug',
            'demo',
            '--version',
            '1.0.0',
            '--license',
            'Apache-2.0',
          ],
          {
            cwd: dir,
            homeDir: dir,
            env: {},
            fetchImpl,
            print: () => {},
            warn: () => {},
          }
        ),
      /Refusing private Blob URL/,
      `expected upload grant ${putUrl} to fail closed`
    );
    assert.equal(putCalled, false, `must not PUT to blocked URL ${putUrl}`);
  }
});

test('runHubPublish rejects -0 and > 2147483647 pollIntervalMs in waitForPublishJob', async (t) => {
  const { dir, packFile, sha256 } = await setupPublishFixture(t);
  const blobUrl = `https://abc.public.blob.vercel-storage.com/sha256/${sha256}.knolo`;

  for (const badInterval of [-0, 2_147_483_648, Number.POSITIVE_INFINITY]) {
    let jobPolls = 0;
    const fetchImpl = async (url, init) => {
      const target = String(url);
      if (target.endsWith('/api/v1/account')) {
        return new Response(JSON.stringify({ publisherHandle: 'acme' }), {
          status: 200,
        });
      }
      if (target.endsWith('/api/upload/token')) {
        return new Response(
          JSON.stringify({
            reused: true,
            url: blobUrl,
            pathname: `sha256/${sha256}.knolo`,
          }),
          { status: 200 }
        );
      }
      if (target.endsWith('/api/upload/complete')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (target.endsWith('/api/v1/publish/verify')) {
        return new Response(JSON.stringify({ jobId: 'job_123' }), {
          status: 200,
        });
      }
      if (target.includes('/api/v1/publish/jobs/')) {
        jobPolls += 1;
        return new Response(JSON.stringify({ status: 'passed' }), {
          status: 200,
        });
      }
      throw new Error(`Unexpected fetch (${init?.method ?? 'GET'}) ${target}`);
    };

    await assert.rejects(
      () =>
        runHubPublish(
          [
            packFile,
            '--slug',
            'demo',
            '--version',
            '1.0.0',
            '--license',
            'Apache-2.0',
          ],
          {
            cwd: dir,
            homeDir: dir,
            env: {},
            fetchImpl,
            pollIntervalMs: badInterval,
            maxPollAttempts: 2,
            sleep: async () => {},
            print: () => {},
            warn: () => {},
          }
        ),
      /pollIntervalMs must be a non-negative number up to 2147483647/,
      `expected pollIntervalMs=${Object.is(badInterval, -0) ? '-0' : badInterval} to be rejected`
    );
    assert.equal(
      jobPolls,
      0,
      'invalid pollIntervalMs must fail before polling'
    );
  }
});
