import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InactivityTracker } from './tracker.js';

const MIN = 60_000;
const ids = (list) => list.map((d) => d.id).sort();

test('quem fica 10 min sem falar é marcado', () => {
  const t = new InactivityTracker(10 * MIN);
  t.join('a', false, 0);
  assert.deepEqual(t.due(9 * MIN), []);
  assert.deepEqual(t.due(10 * MIN), [{ id: 'a', reason: 'sem falar' }]);
});

test('falar zera o relógio', () => {
  const t = new InactivityTracker(10 * MIN);
  t.join('a', false, 0);
  t.touch('a', 8 * MIN);
  assert.deepEqual(t.due(17 * MIN), []);
  assert.deepEqual(ids(t.due(18 * MIN)), ['a']);
});

test('som desativado por 10 min é marcado com o motivo certo', () => {
  const t = new InactivityTracker(10 * MIN);
  t.join('a', false, 0);
  t.touch('a', 5 * MIN);
  t.setDeaf('a', true, 5 * MIN);
  assert.deepEqual(t.due(14 * MIN), []);
  assert.deepEqual(t.due(15 * MIN), [{ id: 'a', reason: 'som desativado' }]);
});

test('reativar o som conta como atividade', () => {
  const t = new InactivityTracker(10 * MIN);
  t.join('a', true, 0);
  t.setDeaf('a', false, 9 * MIN);
  assert.deepEqual(t.due(18 * MIN), []);
  assert.deepEqual(ids(t.due(19 * MIN)), ['a']);
});

test('quem sai do canal deixa de ser acompanhado', () => {
  const t = new InactivityTracker(10 * MIN);
  t.join('a', false, 0);
  t.leave('a');
  assert.deepEqual(t.due(60 * MIN), []);
});

test('sync adiciona quem chegou, remove quem saiu e atualiza som', () => {
  const t = new InactivityTracker(10 * MIN);
  t.join('a', false, 0);
  t.join('b', false, 0);
  t.sync([{ id: 'b', deaf: true }, { id: 'c', deaf: false }], 2 * MIN);
  assert.equal(t.has('a'), false);
  assert.equal(t.has('c'), true);
  // b: sem falar desde 0, ensurdecido desde 2 -> sai por "sem falar" aos 10
  assert.deepEqual(t.due(10 * MIN), [{ id: 'b', reason: 'sem falar' }]);
  // c entrou aos 2 -> só aos 12
  assert.deepEqual(ids(t.due(12 * MIN)), ['b', 'c']);
});

test('reconexão do bot dá relógio novo pra todo mundo', () => {
  const t = new InactivityTracker(10 * MIN);
  t.join('a', false, 0);
  t.resetSpeaking(9 * MIN);
  assert.deepEqual(t.due(18 * MIN), []);
  assert.deepEqual(ids(t.due(19 * MIN)), ['a']);
});

test('touch em quem não está no canal é ignorado', () => {
  const t = new InactivityTracker(10 * MIN);
  t.touch('x', 0);
  assert.equal(t.has('x'), false);
});
