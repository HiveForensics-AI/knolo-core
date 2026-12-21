import { existsSync } from 'node:fs';
import path from 'node:path';

// Windows System32 can provide a WSL bash.exe ahead of Git for Windows.
// WSL cannot use the native paths in the suite's shell redirections.
export function findGitBash(searchPath, exists = existsSync) {
  for (const entry of searchPath.split(';')) {
    const dir = entry.replace(/^"|"$/g, '');
    if (!path.win32.isAbsolute(dir)) continue;
    if (!exists(path.win32.join(dir, 'git.exe'))) continue;
    // Git's installer normally adds Git\cmd, but Git\bin and usr\bin
    // can also be on PATH.
    const bash = path.win32.join(dir, '..', 'bin', 'bash.exe');
    if (exists(bash)) return bash;
  }
  for (const dir of searchPath.split(';')) {
    if (!path.win32.isAbsolute(dir)) continue;
    const candidate = path.win32.join(dir, 'bash.exe');
    if (exists(candidate)) return candidate;
  }
  return 'bash';
}
