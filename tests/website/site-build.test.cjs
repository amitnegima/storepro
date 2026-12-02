const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '../..');

test('build publishes every source page under its original filename without changing contents', () => {
  const sourceDir = path.join(root, 'pages');
  const files = fs.readdirSync(sourceDir, { withFileTypes: true }).filter(entry => entry.isDirectory())
    .flatMap(dir => fs.readdirSync(path.join(sourceDir, dir.name)).filter(name => name.endsWith('.html'))
      .map(name => [name, path.join(sourceDir, dir.name, name)]));
  assert.equal(new Set(files.map(([name]) => name)).size, files.length);
  assert.ok(files.some(([name]) => name === 'index.html'));
  for (const [name, source] of files) {
    assert.deepEqual(fs.readFileSync(path.join(root, 'dist', name)), fs.readFileSync(source), name);
  }
  const generated = fs.readdirSync(path.join(root, 'dist')).filter(name => name.endsWith('.html'));
  assert.deepEqual(generated.sort(), files.map(([name]) => name).sort());
});

test('build excludes local export and development directories', () => {
  for (const name of ['Sample', '.git', '.agents', 'node_modules']) {
    assert.equal(fs.existsSync(path.join(root, 'dist', name)), false, name);
  }
  for (const name of ['study-point.xlsx', 'STOREPRO_STUDY_POINT_REAL_DATA_FULL.pdf', 'STOREPRO_STUDY_POINT_REAL_DATA_VIEW.pdf']) {
    assert.equal(fs.existsSync(path.join(root, 'dist', 'docs', name)), false, name);
  }
});

test('build retains root-level image URLs with unchanged file contents', () => {
  const groups = ['storepro', 'study-point', 'retail'];
  const expected = ['icon-192.png', 'icon-512.png', 'logo-mark.svg', 'logo-hero.svg',
    'logo-study-point-mark.svg', 'favicon-study-point-32.png', 'icon-study-point-180.png',
    'icon-study-point-192.png', 'icon-study-point-512.png', 'meat-icon-192.png', 'meat-icon-512.png'];
  const files = groups.flatMap(group => fs.readdirSync(path.join(root, 'public-files', group))
    .map(name => [name, path.join(root, 'public-files', group, name)]));
  assert.equal(new Set(files.map(([name]) => name)).size, files.length);
  for (const name of expected) assert.ok(files.some(([file]) => file === name), name);
  for (const [name, source] of files) {
    assert.deepEqual(fs.readFileSync(path.join(root, 'dist', name)), fs.readFileSync(source), name);
  }
});

test('published tenant template copies do not contain dashboard PINs', () => {
  for (const name of ['study-point-library-config.csv', 'avian-foods-config.csv']) {
    const source = fs.readFileSync(path.join(root, 'templates', name), 'utf8');
    const output = fs.readFileSync(path.join(root, 'dist', 'templates', name), 'utf8');
    assert.equal((source.match(/^DashboardPIN,[^\r\n]*$/gmi) || []).length, 1);
    assert.equal(output, source.replace(/^DashboardPIN,[^\r\n]*$/gmi, 'DashboardPIN,'));
    assert.match(output, /^DashboardPIN,\r?$/mi);
  }
});
