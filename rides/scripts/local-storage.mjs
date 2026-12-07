import {chmod, lstat, mkdir, realpath, rename} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repository = fileURLToPath(new URL('../../', import.meta.url));

async function inspect(directory) {
  try { return await lstat(directory); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// Resolve ancestor junctions even when the data directory has not been created yet.
async function canonicalPath(directory) {
  if (await inspect(directory)) return realpath(directory);
  const parent = await canonicalPath(path.dirname(directory));
  return path.join(parent, path.basename(directory));
}

export async function prepareLocalStorage({projectRoot = repository, userHome = homedir(), configuredDirectory = process.env.BOOKMAX_DATA_DIR} = {}) {
  const workspace = await realpath(path.dirname(path.resolve(projectRoot)));
  const target = path.resolve(configuredDirectory || path.join(userHome, '.storepro', 'bookmax'));
  const relative = path.relative(workspace, await canonicalPath(target));
  if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`)) {
    throw new Error('Choose a BOOKMAX_DATA_DIR outside the workspace served by Live Server.');
  }

  if (!configuredDirectory) {
    const legacy = path.join(path.resolve(projectRoot), 'rides', '.bookmax-data');
    const previous = await inspect(legacy);
    if (previous) {
      const ownedPath = path.join(await realpath(projectRoot), 'rides', '.bookmax-data');
      if (!previous.isDirectory() || path.relative(ownedPath, await realpath(legacy)) !== '') {
        throw new Error(`Expected the original private ride directory at ${legacy}. Check it before starting the server.`);
      }
      if (await inspect(target)) {
        throw new Error(`Ride data exists at both ${legacy} and ${target}. Stop Live Server and reconcile these directories before restarting.`);
      }
      await mkdir(path.dirname(target), {recursive: true, mode: 0o700});
      try { await rename(legacy, target); }
      catch (error) {
        throw new Error(`Could not move ${legacy} to ${target}. Stop the ride server and Live Server, move the entire original directory to the private location, then restart.`, {cause: error});
      }
    }
  }
  await mkdir(target, {recursive: true, mode: 0o700});
  if (!configuredDirectory && process.platform !== 'win32') await chmod(target, 0o700);
  return target;
}
