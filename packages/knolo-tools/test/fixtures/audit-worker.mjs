import { readFile, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { KnoloOpenClawService } from '../../dist/index.js';
import { withAuditDirectoryLock } from '../../dist/audit-lock.js';
import fsPromises from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';

const [mode, configPath] = process.argv.slice(2);
const config = JSON.parse(await readFile(configPath, 'utf8'));
const service =
  mode === 'write' || mode === 'publish'
    ? await KnoloOpenClawService.create(config)
    : undefined;
process.send({ ready: true });
process.once('message', async () => {
  try {
    if (mode === 'publish') {
      const original = fsPromises.rename;
      fsPromises.rename = async (source, destination) => {
        const result = await original(source, destination);
        if (
          /^qr_[a-f0-9]{24}\.json$/u.test(path.basename(String(destination)))
        ) {
          process.send({ published: true });
          await new Promise(() => {
            setInterval(() => {}, 1_000);
          });
        }
        return result;
      };
      syncBuiltinESMExports();
    }
    if (mode === 'hold' || mode === 'choosing') {
      if (mode === 'choosing') {
        const original = fsPromises.rename;
        fsPromises.rename = async (source, destination) => {
          if (String(source).endsWith('.lock.preparing')) {
            process.send({ registered: true });
            await new Promise(() => {
              setInterval(() => {}, 1_000);
            });
          }
          return original(source, destination);
        };
        syncBuiltinESMExports();
      }
      await withAuditDirectoryLock(config.auditDir, async () => {
        process.send({ acquired: true });
        await new Promise(() => {
          setInterval(() => {}, 1_000);
        });
      });
    } else if (mode === 'exclusive') {
      for (let index = 0; index < 16; index++) {
        await withAuditDirectoryLock(config.auditDir, async () => {
          const canary = path.join(config.auditDir, 'critical-section');
          await writeFile(canary, String(process.pid), { flag: 'wx' });
          await new Promise((resolve) => setTimeout(resolve, 3));
          await unlink(canary);
        });
      }
    } else {
      for (let index = 0; index < 3; index++) {
        if (index % 2) {
          await service.writeEvidenceReceipt({
            imageId: config.mounts[0].id,
            byteSha256: config.mounts[0].sha256,
            stateRoot: config.mounts[0].stateRoot,
            caller: { agentId: 'mcp' },
            tool: 'knolo_kar_verify',
            graphSha256: null,
            outcome: { ok: true },
          });
        } else {
          await service.search({ query: 'refunds' }, { agentId: 'mcp' });
        }
      }
    }
    process.send({ ok: true }, () => process.disconnect());
  } catch (error) {
    process.send({ ok: false, code: error.code, message: error.message }, () =>
      process.disconnect()
    );
  }
});
