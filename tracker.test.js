import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeafTracker } from './tracker.js';

const MIN = 60_000;

test('som desativado por 10 min é marcado', () => {
  const t = new DeafTracker(10 * MIN);
  t.update('a', true, 0);
  assert.deepEqual(t.due(9 * MIN), []);
  assert.deepEqual(t.due(10 * MIN), ['a']);
});

test('quem está com o som ligado nunca é marcado', () => {
  const t = new DeafTracker(10 * MIN);
  t.update('a', false, 0);
  assert.deepEqual(t.due(60 * MIN), []);
});

test('reativar o som zera o relógio', () => {
  const t = new DeafTracker(10 * MIN);
  t.update('a', true, 0);
  t.update('a', false, 8 * MIN);
  t.update('a', true, 9 * MIN);
  assert.deepEqual(t.due(18 * MIN), []);
  assert.deepEqual(t.due(19 * MIN), ['a']);
});

test('continuar com o som desativado não reinicia o relógio', () => {
  const t = new DeafTracker(10 * MIN);
  t.update('a', true, 0);
  t.update('a', true, 5 * MIN);
  assert.deepEqual(t.due(10 * MIN), ['a']);
});

test('quem sai do canal deixa de ser acompanhado', () => {
  const t = new DeafTracker(10 * MIN);
  t.update('a', true, 0);
  t.leave('a');
  assert.deepEqual(t.due(60 * MIN), []);
});

test('sync adiciona quem chegou ensurdecido e remove quem saiu', () => {
  const t = new DeafTracker(10 * MIN);
  t.update('a', true, 0);
  t.sync([{ id: 'b', deaf: true }, { id: 'c', deaf: false }], 2 * MIN);
  assert.equal(t.has('a'), false);
  assert.equal(t.has('b'), true);
  assert.equal(t.has('c'), false);
  assert.deepEqual(t.due(12 * MIN), ['b']);
});
