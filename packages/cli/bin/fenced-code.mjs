/** Put code in a Markdown block that it cannot end. */
export function fenced(code, language) {
  const runs = (code.match(/`+/gu) ?? []).map((run) => run.length);
  const fence = '`'.repeat(Math.max(3, ...runs.map((length) => length + 1)));
  return `${fence}${language}\n${code}\n${fence}`;
}
