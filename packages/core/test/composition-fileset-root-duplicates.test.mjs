import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPOSITION_MAX_FILES,
  CompositionError,
  compositionFileSetRoot,
} from '../dist/composition/index.js';

function makeDigest(index) {
  return `sha256-${index.toString(16).padStart(64, '0')}`;
}

test('compositionFileSetRoot rejects duplicate paths with COMPOSITION_DUPLICATE', () => {
  const digestA = makeDigest(1);
  const digestB = makeDigest(2);

  assert.throws(
    () =>
      compositionFileSetRoot([
        { path: 'docs/guide.md', sha256: digestA },
        { path: 'docs/guide.md', sha256: digestB },
      ]),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_DUPLICATE' && err.path === 'files',
  );

  assert.throws(
    () =>
      compositionFileSetRoot([
        { path: 'docs/guide.md', sha256: digestA },
        { path: 'docs/guide.md', sha256: digestA },
      ]),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_DUPLICATE' && err.path === 'files',
  );

  assert.throws(
    () =>
      compositionFileSetRoot([
        { path: 'a.txt', sha256: digestA },
        { path: 'b.txt', sha256: digestB },
        { path: 'a.txt', sha256: makeDigest(3) },
      ]),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_DUPLICATE' && err.path === 'files',
  );
});

test('compositionFileSetRoot rejects file sets exceeding COMPOSITION_MAX_FILES with COMPOSITION_INVALID', () => {
  const tooMany = Array.from({ length: COMPOSITION_MAX_FILES + 1 }, (_, i) => ({
    path: `dir/file-${i}.txt`,
    sha256: makeDigest(i + 1),
  }));

  assert.throws(
    () => compositionFileSetRoot(tooMany),
    (err) => err instanceof CompositionError && err.code === 'COMPOSITION_INVALID' && err.path === 'files',
  );
});

test('compositionFileSetRoot computes identical order-independent roots for unique file sets up to COMPOSITION_MAX_FILES', () => {
  const smallForward = [
    { path: 'alpha.txt', sha256: makeDigest(10) },
    { path: 'nested/beta.txt', sha256: makeDigest(20) },
    { path: 'zeta.txt', sha256: makeDigest(30) },
  ];
  const smallReordered = [smallForward[2], smallForward[0], smallForward[1]];

  const smallRootA = compositionFileSetRoot(smallForward);
  const smallRootB = compositionFileSetRoot(smallReordered);
  assert.match(smallRootA, /^sha256-[0-9a-f]{64}$/);
  assert.equal(smallRootA, smallRootB);

  const maxForward = Array.from({ length: COMPOSITION_MAX_FILES }, (_, i) => ({
    path: `batch/item-${String(i).padStart(3, '0')}.json`,
    sha256: makeDigest(i + 100),
  }));
  const maxReversed = [...maxForward].reverse();

  const maxRootA = compositionFileSetRoot(maxForward);
  const maxRootB = compositionFileSetRoot(maxReversed);
  assert.match(maxRootA, /^sha256-[0-9a-f]{64}$/);
  assert.equal(maxRootA, maxRootB);

  const emptyRoot = compositionFileSetRoot([]);
  assert.match(emptyRoot, /^sha256-[0-9a-f]{64}$/);
});
