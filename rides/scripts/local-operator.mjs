import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {readFile, rename, unlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const hashFile = directory => join(directory, 'operator-key.sha256');
const makeKey = () => randomBytes(24).toString('base64url');
const keyHash = key => createHash('sha256').update(key).digest('hex');

export async function readLocalOperatorHash(directory) {
  const hash = (await readFile(hashFile(directory), 'utf8')).trim();
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid local operator key file. Run npm run rides:operator-key to replace it.');
  return hash;
}

export async function initializeLocalOperator(directory) {
  const key = makeKey();
  try {
    await writeFile(hashFile(directory), keyHash(key), {flag: 'wx', mode: 0o600});
    return key;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    await readLocalOperatorHash(directory);
    return null;
  }
}

export async function replaceLocalOperatorKey(directory) {
  const key = makeKey();
  const temp = join(directory, 'operator-' + randomUUID() + '.tmp');
  await writeFile(temp, keyHash(key), {flag: 'wx', mode: 0o600});
  try { await rename(temp, hashFile(directory)); }
  finally { await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
  return key;
}
