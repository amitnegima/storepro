import { existsSync, lstatSync, readlinkSync, symlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The VS Code workspace serves the parent folder. Expose only built public assets.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const workspace = dirname(root);
for (const name of ['rides', 'assets']) {
  const link = join(workspace, name);
  const target = join(root, 'dist', name);
  if (!existsSync(target)) throw new Error('Build the site before configuring Live Server.');
  if (existsSync(link) || lstatSync(link, {throwIfNoEntry: false})) {
    const stat = lstatSync(link);
    if (!stat.isSymbolicLink() || resolve(dirname(link), readlinkSync(link)).toLowerCase() !== target.toLowerCase())
      throw new Error('Refusing to replace existing workspace path: ' + link);
  } else symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
}
console.log('Live Server: http://127.0.0.1:5500/' + encodeURIComponent(root.split(/[/\\]/).pop()) + '/dist/index.html');
