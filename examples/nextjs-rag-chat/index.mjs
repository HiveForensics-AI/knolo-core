import { rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const target = 'my-kb-chat';
const scaffolder = './node_modules/create-knolo-app/bin/index.mjs';
if (!existsSync(scaffolder)) {
  console.error(`Missing create-knolo-app binary at ${scaffolder}. Run npm install first.`);
  process.exit(1);
}
if (existsSync(target)) {
  rmSync(target, { recursive: true, force: true });
}

const result = spawnSync(process.execPath, [scaffolder, target], {
  stdio: 'inherit',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log('\nScaffolded ./my-kb-chat');
console.log('Next commands:');
console.log('  cd my-kb-chat');
console.log('  npm install');
console.log('  npm run knolo:build');
console.log('  npm run dev');
