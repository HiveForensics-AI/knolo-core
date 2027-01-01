// Optional real-host check. Only run in the disposable project from smoke.mjs.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, rename } from 'node:fs/promises';
import path from 'node:path';

export async function checkHost(muse, project, names) {
  assert(path.isAbsolute(muse), '--muse needs an absolute path to Muse Code');
  const home = path.join(path.dirname(project), 'home');
  const temp = path.join(home, 'tmp');
  const env = {
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(home, 'roaming'),
    LOCALAPPDATA: path.join(home, 'local'),
    XDG_CONFIG_HOME: path.join(home, 'config'),
    XDG_DATA_HOME: path.join(home, 'data'),
    XDG_CACHE_HOME: path.join(home, 'cache'),
    XDG_STATE_HOME: path.join(home, 'state'),
    TMPDIR: temp,
    TEMP: temp,
    TMP: temp,
  };
  for (const dir of new Set(Object.values(env))) {
    await mkdir(dir, { recursive: true });
  }
  for (const key of ['PATH', 'SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  // Echo alone can succeed without a server. Require all four qualified tools.
  const tools = names.map((name) => `mcp__knolo__${name}`);
  const run = () => {
    const result = spawnSync(
      muse,
      [
        'exec',
        '--provider',
        'echo',
        '--trust-workspace',
        '--disable-shell',
        '--disable-write',
        '--disable-web-tools',
        '--disable-reminders',
        '--no-foreign-personal-context',
        '--no-session-log',
        '--config',
        `run.toolset=${JSON.stringify(tools)}`,
        'knolo-host-check',
      ],
      { cwd: project, env, encoding: 'utf8', timeout: 45000, windowsHide: true }
    );
    if (result.error) throw result.error;
    assert.equal(result.signal, null);
    return result;
  };

  const file = path.join(project, '.mcp.json');
  const off = path.join(project, 'inert.json');
  await rename(file, off);
  try {
    const absent = run();
    assert.notEqual(absent.status, 0, 'No server should mean no Knolo tools');
    for (const tool of tools) assert(absent.stderr.includes(tool), tool);
  } finally {
    await rename(off, file);
  }
  const present = run();
  assert.equal(
    present.status,
    0,
    'Muse Code did not resolve the Knolo toolset'
  );
  assert.match(present.stdout, /knolo-host-check/);
}
