import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCoreModule } from '../bin/load-core.mjs';

test('loadCoreModule rejects remote file URL hosts and embedded credentials', async () => {
  await assert.rejects(
    () => loadCoreModule(['file://attacker.example/share/evil.mjs'], () => true),
    (err) => err instanceof TypeError && /local host/i.test(err.message)
  );
  await assert.rejects(
    () => loadCoreModule(['FILE://192.0.2.1/share/evil.mjs'], () => true),
    (err) => err instanceof TypeError && /local host/i.test(err.message)
  );
  await assert.rejects(
    () => loadCoreModule(['file://user:pass@localhost/tmp/mod.mjs'], () => true),
    (err) => err instanceof TypeError && /valid file URL|credentials/i.test(err.message)
  );
});
