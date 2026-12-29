import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSkillPutUrl, isPrivateSkillHost } from '../bin/skill.mjs';

test('assertSkillPutUrl blocks NAT64, IPv4-compatible, IPv4-translated, 6to4, Teredo, site-local, multicast, discard, and documentation IPv6 URLs', () => {
  for (const blocked of [
    'https://[64:ff9b::169.254.169.254]/upload',
    'https://[64:ff9b::a9fe:a9fe]/upload',
    'https://[64:ff9b::127.0.0.1]/upload',
    'https://[64:ff9b:1::127.0.0.1]/upload',
    'https://[::127.0.0.1]/upload',
    'https://[::7f00:1]/upload',
    'https://[::ffff:0:127.0.0.1]/upload',
    'https://[::ffff:0:a9fe:a9fe]/upload',
    'https://[2002:7f00:0001::]/upload',
    'https://[2002:a9fe:a9fe::1]/upload',
    'https://[2001:0::1]/upload',
    'https://[2001:db8::1]/upload',
    'https://[fec0::1]/upload',
    'https://[ff02::1]/upload',
    'https://[100::1]/upload',
  ]) {
    assert.throws(
      () => assertSkillPutUrl(blocked),
      /refusing a private upload URL/,
      `expected ${blocked} to be rejected`
    );
  }

  for (const allowed of [
    'https://[2606:4700:4700::1111]/upload',
    'https://[2001:4860:4860::8888]/upload',
    'https://abc.public.blob.vercel-storage.com/sha256/test',
  ]) {
    assert.equal(assertSkillPutUrl(allowed), allowed);
  }
});

test('isPrivateSkillHost rejects all zone-qualified IPv6 hosts while allowing public IPv6', () => {
  for (const blocked of [
    '2606:4700:4700::1111%eth0',
    '[2606:4700:4700::1111%25eth0]',
    'fe80::1%eth0',
    '[fe80::1%25en0]',
  ]) {
    assert.equal(
      isPrivateSkillHost(blocked),
      true,
      `expected ${blocked} to be rejected`
    );
  }
  assert.equal(isPrivateSkillHost('2606:4700:4700::1111'), false);
  assert.equal(isPrivateSkillHost('[2001:4860:4860::8888]'), false);
});
