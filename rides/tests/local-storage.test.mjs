import assert from 'node:assert/strict';
import {test} from 'node:test';
import {access, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {prepareLocalStorage} from '../scripts/local-storage.mjs';

async function fixture(t) {
  const temporary = await realpath(tmpdir());
  const directory = await mkdtemp(path.join(temporary, 'storepro-storage-'));
  t.after(async () => {
    assert.equal(path.dirname(await realpath(directory)), temporary);
    assert.match(path.basename(directory), /^storepro-storage-/);
    await rm(directory, {recursive: true, force: true});
  });
  const projectRoot = path.join(directory, 'workspace', 'storepro');
  const userHome = path.join(directory, 'user');
  await mkdir(path.join(projectRoot, 'rides'), {recursive: true});
  await mkdir(userHome);
  return {options: {projectRoot, userHome, configuredDirectory: ''}, legacy: path.join(projectRoot, 'rides', '.bookmax-data'),
    target: path.join(userHome, '.storepro', 'bookmax')};
}

test('moves the existing local database and companion files together outside the served workspace', async t => {
  const {options, legacy, target} = await fixture(t);
  await mkdir(legacy);
  const files = ['bookmax.sqlite', 'bookmax.sqlite-wal', 'bookmax.sqlite-shm'];
  for (const name of files) await writeFile(path.join(legacy, name), `fictional contents of ${name}`);
  assert.equal(await prepareLocalStorage(options), target);
  assert.equal(await prepareLocalStorage(options), target);
  await assert.rejects(access(legacy), {code: 'ENOENT'});
  assert.deepEqual((await readdir(target)).sort(), [...files].sort());
  for (const name of files) assert.equal(await readFile(path.join(target, name), 'utf8'), `fictional contents of ${name}`);
  if (process.platform !== 'win32') assert.equal((await stat(target)).mode & 0o777, 0o700);
});

test('preserves both copies when private and legacy ride directories already exist', async t => {
  const {options, legacy, target} = await fixture(t);
  await mkdir(legacy);
  await mkdir(target, {recursive: true});
  for (const dir of [legacy, target]) await writeFile(path.join(dir, 'bookmax.sqlite'), dir);
  await assert.rejects(prepareLocalStorage(options), /Ride data exists at both/);
  for (const dir of [legacy, target]) assert.equal(await readFile(path.join(dir, 'bookmax.sqlite'), 'utf8'), dir);
});

test('rejects a custom ride directory inside Live Server, including through a junction', async t => {
  const {options} = await fixture(t);
  const alias = path.join(options.userHome, 'points-to-project');
  await symlink(options.projectRoot, alias, process.platform === 'win32' ? 'junction' : 'dir');
  for (const parent of [options.projectRoot, alias]) {
    const configuredDirectory = path.join(parent, 'private');
    await assert.rejects(prepareLocalStorage({...options, configuredDirectory}), /outside the workspace/);
    await assert.rejects(access(configuredDirectory), {code: 'ENOENT'});
  }
});
