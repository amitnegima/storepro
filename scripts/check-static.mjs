import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, relative, resolve, sep } from 'node:path';
import { Script } from 'node:vm';
import { parse } from 'parse5';

const root = resolve(import.meta.dirname, '..');
const siteRoot = resolve(root, 'dist');
const site = new URL('https://storepro.invalid/');
const failures = [];
const browserScripts = new Set();
const checkedScripts = new Set();
const assetRels = new Set(['stylesheet', 'manifest', 'icon', 'apple-touch-icon', 'modulepreload']);
const jsonScriptTypes = new Set(['application/json', 'application/ld+json', 'importmap', 'speculationrules']);
const jsMimeType = /^(?:(?:application|text)\/(?:x-)?(?:java|ecma)script|text\/(?:javascript1\.[0-5]|jscript|livescript))$/;

function report(file, line, message) {
  failures.push(`${file}:${line}: ${message}`);
}

function read(file) {
  return readFileSync(resolve(root, file), 'utf8');
}

function* filesIn(dir) {
  const entries = readdirSync(resolve(root, dir), { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const file = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isFile()) yield file;
    if (dir && entry.isDirectory()) yield* filesIn(file);
  }
}

function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes ?? []) yield* elements(child);
}

function checkReference(value, base, file, line) {
  if (typeof value !== 'string' || !value.trim()) {
    report(file, line, 'expected a file URL');
    return;
  }
  try {
    const url = new URL(value, base);
    if (url.origin !== site.origin) return;

    const pathname = decodeURIComponent(url.pathname);
    const target = resolve(siteRoot, pathname === '/' ? 'index.html' : `.${pathname}`);
    const local = relative(siteRoot, target);
    if (local !== '..' && !local.startsWith(`..${sep}`) && statSync(target, { throwIfNoEntry: false })?.isFile()) {
      return local.split(sep).join('/');
    }
  } catch (error) {
    if (!(error instanceof TypeError || error instanceof URIError)) throw error;
  }
  report(file, line, `invalid or missing local file ${JSON.stringify(value)}`);
}

function checkJson(source, file, line = 1) {
  try {
    return JSON.parse(source);
  } catch (error) {
    const offset = /\bposition (\d+)/.exec(error.message);
    let position = Math.max(source.search(/\S/), 0);
    if (offset) position = Number(offset[1]);
    else if (error.message === 'Unexpected end of JSON input') position = source.length;
    const errorLine = source.slice(0, position).split('\n').length;
    report(file, line + errorLine - 1, 'invalid JSON');
  }
}

function checkNodeSyntax(file, input, line) {
  const args = input === undefined ? ['--check', resolve(root, file)] : ['--input-type=module', '--check'];
  const result = spawnSync(process.execPath, args, { input, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status === 0) return;
  const location = /:(\d+)(?::\d+)?\r?\n/.exec(result.stderr);
  const errorLine = location ? Number(location[1]) : 1;
  const message = /^SyntaxError: .+/m.exec(result.stderr)?.[0] ?? 'JavaScript syntax check failed';
  report(file, line + errorLine - 1, message.trim());
}

function checkBrowserScript(source, file, line, type) {
  if (type === 'module') {
    checkNodeSyntax(file, source, line);
    return;
  }
  try {
    new Script(source, { filename: file, lineOffset: line - 1 });
  } catch (error) {
    const location = /:(\d+)(?::\d+)?\r?\n/.exec(error.stack);
    report(file, location ? Number(location[1]) : line, `SyntaxError: ${error.message}`);
  }
}

function checkHtml(file) {
  const nodes = [...elements(parse(readFileSync(resolve(siteRoot, file), 'utf8'), { sourceCodeLocationInfo: true }))];
  const page = new URL(file, site);
  const baseHref = nodes.find(node => node.tagName === 'base')?.attrs.find(attr => attr.name === 'href')?.value;
  const base = (baseHref && URL.parse(baseHref, page)) || page;

  for (const node of nodes) {
    if (!node.sourceCodeLocation || (node.tagName !== 'script' && node.tagName !== 'link')) continue;
    const attrs = Object.fromEntries(node.attrs.map(attr => [attr.name, attr.value]));
    const { startLine, startTag } = node.sourceCodeLocation;
    if (node.tagName === 'link') {
      const rels = (attrs.rel ?? '').toLowerCase().split(/\s+/);
      if (rels.some(rel => assetRels.has(rel))) checkReference(attrs.href, base, file, startLine);
      continue;
    }

    const type = (attrs.type ?? '').trim().toLowerCase();
    const isJavaScript = !type || type === 'module' || jsMimeType.test(type);
    const source = node.childNodes.map(child => child.value).join('');
    if (attrs.src !== undefined) {
      const target = checkReference(attrs.src, base, file, startLine);
      if (target && isJavaScript && !target.startsWith('vendor/')) {
        browserScripts.add(target);
        const key = `${target}:${type === 'module' ? 'module' : 'classic'}`;
        if (!checkedScripts.has(key)) {
          checkedScripts.add(key);
          checkBrowserScript(readFileSync(resolve(siteRoot, target), 'utf8'), target, 1, type);
        }
      }
    } else if (isJavaScript) {
      checkBrowserScript(source, file, startTag.endLine, type);
    } else if (jsonScriptTypes.has(type)) {
      checkJson(source, file, startTag.endLine);
    }
  }
}

const rootFiles = [...filesIn('')];
const pages = [...filesIn('dist')].filter(file => extname(file) === '.html').map(file => file.slice('dist/'.length));
for (const file of pages) checkHtml(file);

const sourceFiles = [
  ...rootFiles,
  ...['assets', 'scripts', 'push', 'tests', 'supabase/tests'].flatMap(dir => [...filesIn(dir)])
];
for (const file of sourceFiles) {
  if (browserScripts.has(file) || !/\.[cm]?js$/.test(file)) continue;
  if (file === 'sw.js' || (file.startsWith('assets/') && extname(file) === '.js')) {
    checkBrowserScript(read(file), file, 1, '');
  } else {
    checkNodeSyntax(file, undefined, 1);
  }
}

const configs = new Map();
for (const file of sourceFiles.filter(file => extname(file) === '.json')) {
  configs.set(file, checkJson(read(file), file));
}

for (const file of ['vercel.json', 'manifest.json', 'sw.js']) {
  if (!rootFiles.includes(file)) report(file, 1, 'required site file is missing');
}

function configList(file, key) {
  const values = configs.get(file)?.[key];
  if (values === undefined) return [];
  if (Array.isArray(values)) return values;
  report(file, 1, `${key} must be an array`);
  return [];
}

const manifest = configs.get('manifest.json');
const manifestUrl = new URL('manifest.json', site);
if (manifest?.start_url !== undefined) checkReference(manifest.start_url, manifestUrl, 'manifest.json', 1);
for (const icon of configList('manifest.json', 'icons')) checkReference(icon?.src, manifestUrl, 'manifest.json', 1);

for (const rewrite of configList('vercel.json', 'rewrites')) {
  const destination = rewrite?.destination;
  if (typeof destination !== 'string' || !/\/:[\w-]+/.test(destination)) {
    checkReference(destination, site, 'vercel.json', 1);
  }
}

if (rootFiles.includes('sw.js')) {
  const worker = read('sw.js');
  const shell = /\bSHELL_FILES\s*=\s*\[([^\]]*)\]/.exec(worker);
  if (shell) {
    const line = worker.slice(0, shell.index).split('\n').length;
    const urls = checkJson(`[${shell[1].replace(/'/g, '"').replace(/,\s*$/, '')}]`, 'sw.js', line);
    for (const url of urls ?? []) checkReference(url, site, 'sw.js', line);
  } else {
    report('sw.js', 1, 'expected a literal SHELL_FILES array');
  }
}

if (failures.length) {
  for (const failure of failures) console.error(failure);
  console.error(`Static checks failed (${failures.length} ${failures.length === 1 ? 'error' : 'errors'}).`);
  process.exitCode = 1;
} else {
  console.log(`Static checks passed (${pages.length} HTML pages).`);
}
