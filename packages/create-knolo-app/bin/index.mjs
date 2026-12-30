#!/usr/bin/env node

import {
  cpSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = path.resolve(__dirname, '../template');

function printUsage() {
  console.log('Usage: create-knolo-app <project-name>');
}

const WINDOWS_RESERVED_DEVICE_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

export function isWindowsReservedName(name) {
  if (typeof name !== 'string' || name.length === 0) return false;
  const base = name.split('.')[0];
  return WINDOWS_RESERVED_DEVICE_NAME.test(base);
}

export function validateName(name) {
  if (typeof name !== 'string' || name.length === 0) return false;
  if (!/^[a-z0-9][a-z0-9-_]*$/i.test(name)) return false;
  if (isWindowsReservedName(name)) return false;
  return true;
}

export function scaffold(projectName, cwd = process.cwd()) {
  if (!validateName(projectName)) {
    if (isWindowsReservedName(projectName)) {
      throw new Error(
        `Project name cannot be a Windows reserved device name: ${projectName}`
      );
    }
    throw new Error(
      'Project name must start with a letter/number and only include letters, numbers, - or _.'
    );
  }
  const destination = path.resolve(cwd, projectName);
  try {
    mkdirSync(destination);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'EEXIST') {
      throw new Error(`Target directory already exists: ${projectName}`);
    }
    throw error;
  }

  try {
    cpSync(TEMPLATE_DIR, destination, { recursive: true });
    // npm omits .gitignore from the tarball. Restore its name in the app.
    renameSync(
      path.join(destination, 'gitignore'),
      path.join(destination, '.gitignore')
    );

    const packageJsonPath = path.join(destination, 'package.json');
    const parsed = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
    parsed.name = projectName;
    writeFileSync(
      packageJsonPath,
      `${JSON.stringify(parsed, null, 2)}\n`,
      'utf8'
    );
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }

  console.log(`\n✔ Created ${projectName}`);
  console.log('\nNext steps:');
  console.log(`  cd ${projectName}`);
  console.log('  npm install');
  console.log('  npm run dev');
  console.log('\nIf this is your first run, build the knowledge pack once:');
  console.log('  npm run knolo:build\n');
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || args[0] === '--help' || args[0] === '-h') {
    printUsage();
    process.exit(args.length === 1 ? 0 : 1);
  }

  const [projectName] = args;
  if (!validateName(projectName)) {
    if (isWindowsReservedName(projectName)) {
      console.error(
        'Project name cannot be a Windows reserved device name (CON, PRN, AUX, NUL, COM1-COM9, LPT1-LPT9).'
      );
    } else {
      console.error(
        'Project name must start with a letter/number and only include letters, numbers, - or _.'
      );
    }
    process.exit(1);
  }

  try {
    scaffold(projectName);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

function isDirectExecution() {
  if (!process.argv[1]) return false;
  try {
    return (
      realpathSync(fileURLToPath(import.meta.url)) ===
      realpathSync(path.resolve(process.argv[1]))
    );
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  main();
}
