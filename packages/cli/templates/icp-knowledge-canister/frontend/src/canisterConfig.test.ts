import { describe, expect, it } from 'vitest';

import {
  IC_REPLICA_HOST,
  LOCAL_REPLICA_HOST,
  isLocalPage,
  resolveCanisterId,
  resolveNetwork,
  resolveReplicaHost,
} from './canisterConfig';

describe('canister config helpers', () => {
  it('prefers an explicit canister id', () => {
    expect(resolveCanisterId('  aaaaa-aa  ', 'bbbbb-bb')).toBe('aaaaa-aa');
  });

  it('falls back to the dfx-derived canister id', () => {
    expect(resolveCanisterId(undefined, ' bkyz2-fmaaa-aaaaa-qaaaq-cai ')).toBe(
      'bkyz2-fmaaa-aaaaa-qaaaq-cai'
    );
  });

  it('detects local pages and local replica defaults', () => {
    expect(isLocalPage('localhost')).toBe(true);
    expect(resolveNetwork(undefined, '127.0.0.1')).toBe('local');
    expect(resolveReplicaHost('localhost', undefined)).toBe(LOCAL_REPLICA_HOST);
  });

  it('uses ic defaults away from localhost', () => {
    expect(isLocalPage('knolo.example')).toBe(false);
    expect(resolveNetwork(undefined, 'knolo.example')).toBe('ic');
    expect(resolveReplicaHost('knolo.example', undefined)).toBe(
      IC_REPLICA_HOST
    );
  });

  it('accepts valid https and loopback http replica host overrides', () => {
    expect(resolveReplicaHost('knolo.example', 'https://icp-api.io/')).toBe(
      'https://icp-api.io'
    );
    expect(resolveReplicaHost('localhost', 'http://127.0.0.1:4943/')).toBe(
      'http://127.0.0.1:4943'
    );
    expect(resolveReplicaHost('localhost', 'http://[::1]:4943')).toBe(
      'http://[::1]:4943'
    );
  });

  it('rejects unsafe schemes, credentials, cleartext remote http, and malformed host overrides', () => {
    for (const bad of [
      'javascript:alert(1)',
      'https://user:pass@evil.example',
      'https://@evil.example',
      'https:@evil.example',
      'https:\\@evil.example',
      'https:\\evil.example',
      'https:evil.example',
      'https:///evil.example',
      'ftp://icp-api.io',
      'http://evil.example:4943',
      'https://icp-api.io?q=1',
      'https://icp-api.io?',
      'https://icp-api.io#frag',
      'https://icp-api.io#',
      'not a url with spaces',
    ]) {
      expect(() => resolveReplicaHost('knolo.example', bad)).toThrow(
        /Invalid replica host override/
      );
    }
  });
});
