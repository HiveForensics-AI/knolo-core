import fs from 'node:fs/promises';

if (process.argv.length > 4) {
  throw new Error(
    'Usage: node scripts/convert-banking77.mjs [source.csv] [output.json]'
  );
}
const sourcePath =
  process.argv[2] ?? '/tmp/knolo-banking77-source/banking_data/test.csv';
const outputPath = process.argv[3] ?? './tasks-500.json';
const csv = await fs.readFile(sourcePath, 'utf8');
const rows = parseCsv(csv);
if (rows.length < 500)
  throw new Error(`BANKING77 source contains only ${rows.length} rows.`);
const byCategory = new Map();
for (const row of rows) {
  const category = row.category?.trim();
  const text = row.text?.trim();
  if (!category || !text) continue;
  const bucket = byCategory.get(category) ?? [];
  bucket.push({ category, text });
  byCategory.set(category, bucket);
}
const categories = [...byCategory.keys()].sort();
const selected = [];
for (let index = 0; selected.length < 500; index++) {
  let added = false;
  for (const category of categories) {
    const item = byCategory.get(category)?.[index];
    if (!item) continue;
    selected.push(item);
    added = true;
    if (selected.length === 500) break;
  }
  if (!added) throw new Error('Unable to select 500 BANKING77 examples.');
}
const tasks = selected.map(({ category, text }, index) => ({
  id: `banking77-${String(index + 1).padStart(3, '0')}`,
  family: category,
  query: text,
  expectedIntent: category,
  expectation: {
    mode: 'answer',
    requiredTerms: category.split(/[\s_]+/u).filter(Boolean),
  },
}));
const dataset = {
  schema: 'knolo.reflex.benchmark-dataset/v1',
  kind: 'public-seed',
  taskType: 'intent-classification',
  description:
    'Stratified 500-example BANKING77 test subset; public seed for structural evaluation only.',
  source: {
    name: 'BANKING77',
    publisher: 'PolyAI',
    repository: 'https://github.com/PolyAI-LDN/task-specific-datasets',
    license: 'CC BY 4.0',
    split: 'test',
  },
  tasks,
};
await fs.writeFile(outputPath, `${JSON.stringify(dataset, null, 2)}\n`);
console.log(
  `Converted ${tasks.length} stratified BANKING77 examples to ${outputPath}`
);

function parseCsv(value) {
  const input = value.replace(/^\uFEFF/u, '');
  const records = [];
  let field = '';
  let record = [];
  let quoted = false;
  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    const next = input[index + 1];
    if (character === '"' && quoted && next === '"') {
      field += '"';
      index++;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === ',' && !quoted) {
      record.push(field);
      field = '';
    } else if (character === '\n' && !quoted) {
      record.push(field.replace(/\r$/u, ''));
      if (record.length > 1 || record[0] !== '') records.push(record);
      field = '';
      record = [];
    } else {
      field += character;
    }
  }
  if (quoted) {
    throw new Error('BANKING77 CSV contains an unterminated quoted field.');
  }
  if (field || record.length) {
    record.push(field.replace(/\r$/u, ''));
    if (record.length > 1 || record[0] !== '') records.push(record);
  }
  const [rawHeader, ...data] = records;
  if (!rawHeader) {
    throw new Error(
      'BANKING77 CSV header must include text and category columns.'
    );
  }
  const header = rawHeader.map((name) => name.trim());
  if (!header.includes('text') || !header.includes('category')) {
    throw new Error(
      'BANKING77 CSV header must include text and category columns.'
    );
  }
  return data.map((row) => {
    const entry = Object.create(null);
    header.forEach((name, index) => {
      if (name) entry[name] = row[index] ?? '';
    });
    return entry;
  });
}
