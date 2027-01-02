import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSystemPrompt } from '../dist/index.js';

const templateAgent = (template) => ({
  id: 'prompt.agent',
  version: 1,
  systemPrompt: { format: 'markdown', template },
  retrievalDefaults: { namespace: ['support'] },
});

const PROTOTYPE_KEYS = [
  'constructor',
  'toString',
  'valueOf',
  'hasOwnProperty',
  '__proto__',
  'isPrototypeOf',
];

test('buildSystemPrompt rejects placeholders that only exist on Object.prototype', () => {
  for (const key of PROTOTYPE_KEYS) {
    assert.throws(
      () =>
        buildSystemPrompt(templateAgent(`Hello {{name}}. {{${key}}}`), {
          name: 'Ava',
        }),
      new RegExp(`missing patch value for placeholder: ${key}$`),
      key
    );
    assert.throws(
      () => buildSystemPrompt(templateAgent(`{{ ${key} }}`)),
      /missing patch value for placeholder/,
      `${key} with the default patch`
    );
  }
});

test('placeholder names may use letters of any alphabet', () => {
  const patch = {
    이름: '지민',
    prénom: 'Zoé',
    नाम: 'आशा',
    客户_2: '王芳',
    name: 'Ava',
  };
  for (const [key, value] of Object.entries(patch)) {
    const agent = templateAgent(`Hello {{${key}}}, {{ ${key} }}.`);
    assert.equal(buildSystemPrompt(agent, patch), `Hello ${value}, ${value}.`);
    // A missing value is reported for these names too.
    assert.throws(
      () => buildSystemPrompt(agent, {}),
      new RegExp(`missing patch value for placeholder: ${key}$`)
    );
  }
  // Text that is not a name stays as it is.
  const other = '{{ 이름 님 }} {{#if x}} {{🏠}} {{}}';
  assert.equal(buildSystemPrompt(templateAgent(other), {}), other);
});

test('buildSystemPrompt ignores inherited patch fields', () => {
  const inherited = Object.create({ name: 'Mallory' });
  assert.throws(
    () => buildSystemPrompt(templateAgent('Hello {{name}}.'), inherited),
    /missing patch value for placeholder: name$/
  );
});

test('rendering cannot fall through to an inherited patch value', () => {
  const patch = Object.create({ tone: 'inherited' });
  Object.defineProperty(patch, 'name', {
    get() {
      delete patch.tone;
      return 'Ava';
    },
  });
  patch.tone = 'own';
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{name}} {{tone}}'), patch),
    /missing patch value for placeholder: tone$/
  );
  const repeated = Object.create({ name: 'inherited' });
  Object.defineProperty(repeated, 'name', {
    configurable: true,
    get() {
      delete repeated.name;
      return 'own';
    },
  });
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{name}} {{name}}'), repeated),
    /missing patch value for placeholder: name$/
  );
});

test('a missing placeholder is reported before any patch getter runs', () => {
  let reads = 0;
  const patch = {
    get name() {
      reads += 1;
      return 'Ava';
    },
  };
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{name}} {{tone}}'), patch),
    /missing patch value for placeholder: tone$/
  );
  assert.equal(reads, 0);
});

test('primitive strings are not valid prompt patches', () => {
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{0}}'), 'x'),
    TypeError
  );
  assert.throws(
    () => buildSystemPrompt(templateAgent('{{length}}'), 'x'),
    TypeError
  );
});

test('buildSystemPrompt still renders own patch values', () => {
  assert.equal(
    buildSystemPrompt(
      templateAgent('{{name}} {{ count }} {{on}} {{constructor}} {{name}}'),
      { name: 'Ava', count: 0, on: false, constructor: 'Ops' }
    ),
    'Ava 0 false Ops Ava'
  );
  const bare = Object.assign(Object.create(null), { name: '' });
  assert.equal(buildSystemPrompt(templateAgent('[{{name}}]'), bare), '[]');
  assert.equal(
    buildSystemPrompt(templateAgent('No placeholders, {{ not closed'), {}),
    'No placeholders, {{ not closed'
  );
  assert.equal(
    buildSystemPrompt(
      { ...templateAgent('unused'), systemPrompt: ['Line 1', 'Line 2'] },
      Object.create({ ignored: true })
    ),
    'Line 1\nLine 2'
  );
  assert.equal(
    buildSystemPrompt(
      templateAgent('{{__proto__}} {{hasOwnProperty}}'),
      JSON.parse('{"__proto__":"own value","hasOwnProperty":false}')
    ),
    'own value false'
  );
});
