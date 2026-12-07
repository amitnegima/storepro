import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {readdir, readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const project = fileURLToPath(new URL('../', import.meta.url));
const directory = path.join(project, 'public');
const embedded = {};
for (const file of (await readdir(directory, {recursive: true, withFileTypes: true})).filter(entry => entry.isFile())) {
  if (file.name.startsWith('.') || file.name === '_headers' || file.name === 'LICENSE') continue;
  const filename = path.join(file.parentPath, file.name);
  const key = '/' + path.relative(directory, filename).replaceAll(path.sep, '/');
  const bytes = await readFile(filename);
  const binary = file.name.endsWith('.png');
  embedded[key] = {binary, data: bytes.toString(binary ? 'base64' : 'utf8'),
    etag: `"${createHash('sha256').update(bytes).digest('hex').slice(0, 24)}"`};
}

await build({absWorkingDir: project, entryPoints: ['worker/sites.js'], bundle: true,
  outfile: 'dist/server/index.js', format: 'esm', target: 'es2022', minify: true,
  plugins: [{name: 'public-assets', setup(builder) {
    builder.onResolve({filter: /^bookmax:assets$/}, () => ({path: 'all', namespace: 'bookmax'}));
    builder.onLoad({filter: /.*/, namespace: 'bookmax'}, () => ({contents: JSON.stringify(embedded), loader: 'json'}));
  }}]});
console.log(`Packaged BookMax Worker with ${Object.keys(embedded).length} static files.`);
