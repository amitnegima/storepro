const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  const events = {}, state = { reloads: 0, confirms: 0, allow: true };
  const body = { appendChild() {} }, root = { style: {} };
  const document = {
    body, documentElement: root,
    querySelector: () => null,
    createElement: () => ({ style: {}, setAttribute() {} }),
    addEventListener: (name, fn) => { events[name] = fn; }
  };
  const window = { scrollY: 0, getComputedStyle: () => ({ overflowY: 'visible' }),
    confirm: () => { state.confirms++; return state.allow; },
    location: { reload: () => { state.reloads++; } } };
  vm.runInNewContext(fs.readFileSync('assets/brand/pull-to-refresh.js', 'utf8'), { document, window });
  const target = { closest: () => null, parentElement: body };
  function swipe(dx, dy) {
    events.touchstart({ target, touches: [{ clientX: 0, clientY: 0 }] });
    events.touchmove({ touches: [{ clientX: dx, clientY: dy }], cancelable: true, preventDefault() {} });
    events.touchend();
  }
  return { events, state, window, swipe };
}

test('only a deliberate downward pull at the top refreshes', () => {
  const t = setup();
  t.swipe(0, 40); t.swipe(100, 90);
  t.window.scrollY = 5; t.swipe(0, 100);
  assert.equal(t.state.reloads, 0);
  t.window.scrollY = 0; t.swipe(0, 100);
  assert.equal(t.state.reloads, 1);
});

test('edited input requires confirmation before refreshing', () => {
  const t = setup();
  t.events.input({ target: { closest: () => ({}) } });
  t.state.allow = false; t.swipe(0, 100);
  assert.equal(t.state.confirms, 1); assert.equal(t.state.reloads, 0);
  t.state.allow = true; t.swipe(0, 100);
  assert.equal(t.state.reloads, 1);
});
