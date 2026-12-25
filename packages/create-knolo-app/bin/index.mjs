#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = path.resolve(__dirname, '../template');

function printUsage() {
  console.log('Usage: create-knolo-app <project-name>');
}

function validateName(name) {
  return /^[a-z0-9][a-z0-9-_]*$/i.test(name);
}

async function scaffold(projectName) {
  const destination = path.resolve(process.cwd(), projectName);
  if (existsSync(destination)) {
    throw new Error(`Target directory already exists: ${projectName}`);
  }

  mkdirSync(destination, { recursive: true });
  // cpSync() on Windows misreads non-ASCII paths: Node exits without an error,
  // or the files land in another folder. The promise version does not.
  await cp(TEMPLATE_DIR, destination, { recursive: true });
  // npm omits .gitignore from the tarball. Restore its name in the app.
  renameSync(path.join(destination, 'gitignore'), path.join(destination, '.gitignore'));

  const packageJsonPath = path.join(destination, 'package.json');
  const parsed = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  parsed.name = projectName;
  writeFileSync(packageJsonPath, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');

  console.log(`\n✔ Created ${projectName}`);
  console.log('\nNext steps:');
  console.log(`  cd ${projectName}`);
  console.log('  npm install');
  console.log('  npm run dev');
  console.log('\nIf this is your first run, build the knowledge pack once:');
  console.log('  npm run knolo:build\n');
}

// A Proxy or a getter on the thrown value can throw a second, raw error.
function errorText(error) {
  try {
    const message = error?.message;
    return typeof message === 'string' ? message : String(error);
  } catch {
    return 'the app could not be created.';
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0] === '--help' || args[0] === '-h') {
    printUsage();
    process.exit(args.length === 1 ? 0 : 1);
  }

  const [projectName] = args;
  if (!validateName(projectName)) {
    console.error('Project name must start with a letter/number and only include letters, numbers, - or _.');
    process.exit(1);
  }

  try {
    await scaffold(projectName);
  } catch (error) {
    console.error(`Error: ${errorText(error)}`);
    process.exit(1);
  }
}

await main();
