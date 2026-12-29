import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_TS_PATH = path.resolve(
  __dirname,
  '../templates/icp-knowledge-canister/frontend/src/canisterConfig.ts'
);
const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadCanisterConfig() {
  const source = fs.readFileSync(CONFIG_TS_PATH, 'utf8');
  const transpiled = ts.transpileModule(source, {
    fileName: 'canisterConfig.ts',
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
  const runner = new Function('exports', 'module', transpiled.outputText);
  runner(moduleObj.exports, moduleObj);
  return moduleObj.exports;
}

test('W8-BUG-11: resolveReplicaHost rejects unsafe schemes, credentials, backslashes, bare query/fragment, cleartext remote http, and malformed overrides', () => {
  const { resolveReplicaHost, LOCAL_REPLICA_HOST, IC_REPLICA_HOST } =
    loadCanisterConfig();

  const { proxy: revoked, revoke } = Proxy.revocable({}, {});
  revoke();

  for (const badOverride of [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://icp-api.io',
    'ws://127.0.0.1:4943',
    'https://user:pass@evil.example',
    'https://user@evil.example',
    'https://@evil.example',
    'https:@evil.example',
    'https:\\@evil.example',
    'https:\\evil.example',
    'https:evil.example',
    'https:///evil.example',
    'http://evil.example:4943',
    'http://127.0.0.1.evil.example:4943',
    'https://icp-api.io?foo=bar',
    'https://icp-api.io?',
    'https://icp-api.io#frag',
    'https://icp-api.io#',
    'https://icp-api.io\r\nX-Bad: 1',
    'not a url with spaces',
    '://missing-scheme',
    123,
    {},
    revoked,
  ]) {
    assert.throws(
      () => resolveReplicaHost('knolo.example', badOverride),
      /Invalid replica host override/
    );
  }

  // Unset or whitespace overrides keep default local/IC behavior.
  assert.equal(resolveReplicaHost('localhost', undefined), LOCAL_REPLICA_HOST);
  assert.equal(resolveReplicaHost('127.0.0.1', '   '), LOCAL_REPLICA_HOST);
  assert.equal(resolveReplicaHost('knolo.example', undefined), IC_REPLICA_HOST);
  assert.equal(resolveReplicaHost('knolo.example', ''), IC_REPLICA_HOST);
});

test('W8-BUG-11: resolveReplicaHost accepts valid https hosts and loopback http hosts', () => {
  const { resolveReplicaHost } = loadCanisterConfig();

  assert.equal(
    resolveReplicaHost('knolo.example', '  https://icp-api.io/  '),
    'https://icp-api.io'
  );
  assert.equal(
    resolveReplicaHost('knolo.example', 'https://replica.example.com:8443'),
    'https://replica.example.com:8443'
  );
  assert.equal(
    resolveReplicaHost('knolo.example', 'https://proxy.example/ic/'),
    'https://proxy.example/ic'
  );
  assert.equal(
    resolveReplicaHost('localhost', 'http://127.0.0.1:4943/'),
    'http://127.0.0.1:4943'
  );
  assert.equal(
    resolveReplicaHost('localhost', 'http://localhost:4943'),
    'http://localhost:4943'
  );
  assert.equal(
    resolveReplicaHost('localhost', 'http://[::1]:4943'),
    'http://[::1]:4943'
  );
  assert.equal(
    resolveReplicaHost('localhost', 'http://demo.localhost:4943'),
    'http://demo.localhost:4943'
  );
});
