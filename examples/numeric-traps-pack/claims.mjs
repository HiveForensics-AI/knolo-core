// Every claim in the skills is a line of the form
//
//   <expression> // <result>
//
// inside a ```js fence. This module finds those lines, runs each expression in
// a fresh vm context and prints the result the way Node's inspect does. The
// notes are only allowed to say what the engine actually returns.
//
// A result of `throws <ErrorName>` means the expression must throw that error.
//
//   node examples/numeric-traps-pack/claims.mjs          check every claim
//   node examples/numeric-traps-pack/claims.mjs --fill   replace `// ?` with
//                                                        the real result
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillsDir = path.join(here, 'skills');

/** Run one expression and describe its outcome as text. */
export function outcome(expression) {
  try {
    const value = vm.runInNewContext(expression, {}, { timeout: 1000 });
    return inspect(value, { breakLength: Infinity, depth: 4 });
  } catch (error) {
    return `throws ${error?.name ?? 'Error'}`;
  }
}

/** Claim lines in the ```js fences of one markdown text. */
export function claimsIn(markdown) {
  const claims = [];
  let inJs = false;
  markdown.split('\n').forEach((line, index) => {
    if (/^```js\s*$/u.test(line)) {
      inJs = true;
      return;
    }
    if (line.startsWith('```')) {
      inJs = false;
      return;
    }
    if (!inJs) return;
    const match = /^(.+?) \/\/ (.+)$/u.exec(line);
    if (match) {
      claims.push({
        line: index + 1,
        expression: match[1],
        expected: match[2],
      });
    }
  });
  return claims;
}

export function skillFiles() {
  return readdirSync(skillsDir)
    .sort()
    .map((name) => path.join(skillsDir, name, 'SKILL.md'));
}

/** Every claim in every skill, with its actual result. */
export function checkAll() {
  const results = [];
  for (const file of skillFiles()) {
    const text = readFileSync(file, 'utf8');
    for (const claim of claimsIn(text)) {
      results.push({
        file: path.relative(here, file),
        ...claim,
        actual: outcome(claim.expression),
      });
    }
  }
  return results;
}

function fill() {
  let filled = 0;
  for (const file of skillFiles()) {
    const text = readFileSync(file, 'utf8');
    const lines = text.split('\n');
    let inJs = false;
    for (let i = 0; i < lines.length; i += 1) {
      if (/^```js\s*$/u.test(lines[i])) inJs = true;
      else if (lines[i].startsWith('```')) inJs = false;
      else if (inJs && lines[i].endsWith(' // ?')) {
        const expression = lines[i].slice(0, -' // ?'.length);
        lines[i] = `${expression} // ${outcome(expression)}`;
        filled += 1;
      }
    }
    writeFileSync(file, lines.join('\n'));
  }
  console.log(`filled ${filled} claim(s)`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.includes('--fill')) fill();
  else {
    const results = checkAll();
    const wrong = results.filter((r) => r.expected !== r.actual);
    for (const r of wrong) {
      console.error(
        `${r.file}:${r.line}  ${r.expression}\n  says    ${r.expected}\n  engine  ${r.actual}`
      );
    }
    console.log(
      `${results.length - wrong.length}/${results.length} claims hold`
    );
    process.exit(wrong.length ? 1 : 0);
  }
}
