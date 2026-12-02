import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const output = join(root, 'dist');
const marker = join(output, '.storepro-generated');
if (existsSync(output)) {
  // Vercel can restore its own unmarked output directory from the build cache.
  // Only its isolated CI environment may replace that directory without a marker.
  const vercelBuild = process.env.VERCEL === '1' && process.env.CI === '1';
  if ((!existsSync(marker) || readFileSync(marker, 'utf8') !== 'StorePro generated site\n') && !vercelBuild) {
    throw new Error('Refusing to replace dist: it is not marked as a StorePro generated site.');
  }
  rmSync(output, { recursive: true });
}
mkdirSync(output);
writeFileSync(marker, 'StorePro generated site\n');

// Only publish site resources. Local exports, credentials and development folders
// are never pulled into the build automatically.
const excluded = name => name.startsWith('.') || /REAL_DATA/i.test(name) || /\.(?:xlsx|xls)$/i.test(name);
for (const dir of ['assets', 'vendor', 'templates', 'docs', 'scripts', 'push', 'supabase']) {
  const source = join(root, dir);
  if (existsSync(source)) cpSync(source, join(output, dir), { recursive: true, filter: path => !excluded(basename(path)) });
}
// Public template copies must not publish tenant dashboard PINs.
for (const name of ['study-point-library-config.csv', 'avian-foods-config.csv']) {
  const file = join(output, 'templates', name);
  if (!existsSync(file)) continue;
  const source = readFileSync(file, 'utf8');
  const rows = source.match(/^DashboardPIN,[^\r\n]*$/gmi) || [];
  if (rows.length !== 1) throw new Error(`Expected exactly one DashboardPIN row in ${name}`);
  writeFileSync(file, source.replace(/^DashboardPIN,[^\r\n]*$/gmi, 'DashboardPIN,'));
}
for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (entry.isFile() && ['.png', '.jpg', '.jpeg', '.svg', '.webp', '.ico', '.json'].includes(extname(entry.name).toLowerCase()) && entry.name !== 'package.json' && entry.name !== 'package-lock.json' && entry.name !== 'vercel.json') {
    cpSync(join(root, entry.name), join(output, entry.name));
  }
}
cpSync(join(root, 'sw.js'), join(output, 'sw.js'));

// Preserve root-level image URLs used by pages, manifests and saved links.
const publicNames = new Set(readdirSync(output));
for (const group of readdirSync(join(root, 'public-files'), { withFileTypes: true })) {
  if (!group.isDirectory()) continue;
  for (const entry of readdirSync(join(root, 'public-files', group.name), { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (publicNames.has(entry.name)) throw new Error(`Duplicate public filename: ${entry.name}`);
    publicNames.add(entry.name);
    cpSync(join(root, 'public-files', group.name, entry.name), join(output, entry.name));
  }
}

const seen = new Map();
for (const domain of readdirSync(join(root, 'pages'), { withFileTypes: true })) {
  if (!domain.isDirectory()) continue;
  for (const entry of readdirSync(join(root, 'pages', domain.name), { withFileTypes: true })) {
    if (!entry.isFile() || extname(entry.name) !== '.html') continue;
    const source = join(root, 'pages', domain.name, entry.name);
    if (seen.has(entry.name) || publicNames.has(entry.name)) throw new Error(`Duplicate public page ${entry.name}: ${seen.get(entry.name) || 'another public file'} and ${relative(root, source)}`);
    seen.set(entry.name, relative(root, source));
    cpSync(source, join(output, entry.name));
  }
}
if (!seen.has('index.html')) throw new Error('Missing index.html source');
console.log(`Built ${seen.size} HTML pages in dist/ with their existing public filenames.`);
