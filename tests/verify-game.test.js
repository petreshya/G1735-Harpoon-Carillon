'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function createHarness() {
  const context = {
    beginPath() {},
    ellipse() {},
    fill() {}
  };
  const canvas = {
    width: 960,
    height: 600,
    getContext: () => context,
    addEventListener() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 600 })
  };
  const elements = new Map();
  const document = {
    querySelector(selector) {
      if (selector === '#game') return canvas;
      if (!elements.has(selector)) elements.set(selector, { textContent: '', value: '', hidden: false, addEventListener() {}, setAttribute() {} });
      return elements.get(selector);
    },
    createElement() {
      return { width: 0, height: 0, getContext: () => context };
    }
  };
  const window = { location: { search: '?debug=1' }, addEventListener() {} };
  const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  vm.runInNewContext(source, { document, window, requestAnimationFrame() {}, Math, Set, console });
  return window.__HARPOON_DEBUG__;
}

test('level data matches available bells and gate counts', () => {
  const game = createHarness();
  assert.deepEqual(Array.from(game.validate()), []);
});

test('Level 1 chord opens its gate and wins', () => {
  const game = createHarness();
  game.reset(0);
  for (const pitch of [0, 2, 4]) assert.equal(game.strike(pitch), true);
  assert.deepEqual(Array.from(game.snapshot().gates), [true]);
  game.advance(0.016);
  assert.equal(game.snapshot().mode, 'won');
});

test('Level 2 requires both split-lane chord targets', () => {
  const game = createHarness();
  game.reset(1);
  for (const pitch of [1, 3, 5]) game.strike(pitch);
  assert.deepEqual(Array.from(game.snapshot().gates), [true, false]);
  for (const pitch of [5, 3, 1]) game.strike(pitch);
  assert.deepEqual(Array.from(game.snapshot().gates), [true, true]);
  game.advance(0.016);
  assert.equal(game.snapshot().mode, 'won');
});

test('fog or timeout produces a loss and reset restores play', () => {
  const game = createHarness();
  game.reset(1);
  game.advance(60);
  assert.equal(game.snapshot().mode, 'lost');
  game.reset(0);
  assert.equal(game.snapshot().mode, 'playing');
  assert.deepEqual(Array.from(game.snapshot().gates), [false]);
});
