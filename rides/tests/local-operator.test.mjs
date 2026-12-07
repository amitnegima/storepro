import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {initializeLocalOperator, readLocalOperatorHash, replaceLocalOperatorKey} from '../scripts/local-operator.mjs';

test('the local operator can replace the current key and only its hash is stored', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'bookmax-key-test-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const first = await initializeLocalOperator(dir);
  assert.match(first, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(await initializeLocalOperator(dir), null);
  const replacement = await replaceLocalOperatorKey(dir);
  assert.notEqual(first, replacement);
  const expected = createHash('sha256').update(replacement).digest('hex');
  assert.equal(await readLocalOperatorHash(dir), expected);
  assert.deepEqual(await readdir(dir), ['operator-key.sha256']);
  assert.equal(await readFile(join(dir, 'operator-key.sha256'), 'utf8'), expected);
});
