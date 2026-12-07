const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function identity(url) {
  const location = new URL(url);
  const nodes = [];
  const document = { title: '', head: { appendChild: node => nodes.push(node) }, createElement: () => ({}), querySelectorAll: () => [], addEventListener: () => {} };
  let manifest;
  class TestBlob { constructor(parts) { manifest = JSON.parse(parts[0]); } }
  class TestURL extends URL { static createObjectURL() { return 'blob:test'; } }
  vm.runInNewContext(fs.readFileSync('assets/library/app-identity.js', 'utf8'), { location, document, navigator: {}, URL: TestURL, URLSearchParams, Blob: TestBlob });
  return { manifest, document };
}

test('library apps have distinct tenant and page identities', () => {
  const dash = identity('https://study-point.storepro.in/dash.html').manifest;
  const enroll = identity('https://study-point.storepro.in/enroll.html').manifest;
  const other = identity('https://storepro.in/dash.html?store=other-library').manifest;
  assert.equal(dash.name, 'Study Point Dashboard');
  assert.equal(enroll.name, 'Study Point Enroll');
  assert.notEqual(dash.id, enroll.id);
  assert.notEqual(dash.id, other.id);
  assert.equal(other.start_url, 'https://storepro.in/dash.html?store=other-library');
  assert.match(enroll.icons[0].src, /library-enroll-192\.png$/);
});
