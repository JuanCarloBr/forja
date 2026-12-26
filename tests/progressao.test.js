// Testes da regra de progressão dupla (progressao.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../progressao.js');
const B = { min: 4, max: 6, inc: 5 };

test('padrões por equipamento', () => {
  assert.deepEqual(P.progDefault('Barra', 'weight'), { min: 4, max: 6, inc: 5 });
  assert.deepEqual(P.progDefault('Smith', 'weight'), { min: 4, max: 6, inc: 5 });
  assert.deepEqual(P.progDefault('Cabo', 'weight'), { min: 5, max: 9, inc: 10 });
  assert.deepEqual(P.progDefault('Máquina', 'weight'), { min: 5, max: 9, inc: 10 });
  assert.deepEqual(P.progDefault('Halter', 'weight'), { min: 6, max: 10, inc: 2 });
  assert.deepEqual(P.progDefault('Kettlebell', 'weight'), { min: 6, max: 10, inc: 2 });
  assert.deepEqual(P.progDefault('Anilha', 'weight'), { min: 8, max: 12, inc: 2.5 });
  assert.deepEqual(P.progDefault('Peso corporal', 'reps'), { min: 5, max: 15, inc: 0 });
  assert.deepEqual(P.progDefault('Outro', 'reps'), { min: 5, max: 15, inc: 0 });
});

test('todas no topo: só normais e até a falha contam', () => {
  const s = (type, w, r) => ({ type, w, r });
  assert.equal(P.progAllTop([s('N', 100, 6), s('N', 100, 6), s('F', 100, 6)], B), true);
  assert.equal(P.progAllTop([s('N', 100, 6), s('N', 100, 6), s('N', 100, 5)], B), false);
  assert.equal(P.progAllTop([s('W', 50, 10), s('N', 100, 6), s('N', 100, 7)], B), true);
  assert.equal(P.progAllTop([s('N', 100, 6), s('D', 80, 3)], B), true);
  assert.equal(P.progAllTop([s('W', 50, 10)], B), false);
  assert.equal(P.progAllTop([], B), false);
});

test('meta de hoje', () => {
  assert.deepEqual(P.progTarget({ type: 'N', w: 100, r: 6 }, true, B), { w: 105, r: 4 });
  assert.deepEqual(P.progTarget({ type: 'N', w: 100, r: 5 }, false, B), { w: 100, r: 6 });
  assert.deepEqual(P.progTarget({ type: 'N', w: 100, r: 6 }, false, B), { w: 100, r: 6 });
  assert.deepEqual(P.progTarget({ type: 'N', w: 100, r: 3 }, false, B), { w: 100, r: 4 });
  assert.deepEqual(P.progTarget({ type: 'W', w: 50, r: 10 }, true, B), { w: 50, r: 10 });
  assert.deepEqual(P.progTarget({ type: 'D', w: 80, r: 8 }, true, B), { w: 80, r: 8 });
  assert.deepEqual(P.progTarget({ type: 'N', w: 61.25, r: 6 }, true, { min: 4, max: 6, inc: 2.5 }), { w: 63.75, r: 4 });
  assert.deepEqual(P.progTarget({ type: 'N', w: null, r: 10 }, false, { min: 5, max: 15, inc: 0 }), { w: null, r: 11 });
  assert.deepEqual(P.progTarget({ type: 'N', w: null, r: 15 }, true, { min: 5, max: 15, inc: 0 }), { w: null, r: 15 });
  assert.deepEqual(P.progTarget({ type: 'N', w: null, r: 6 }, true, B), { w: null, r: 6 });
  assert.equal(P.progTarget(null, true, B), null);
});

test('verde: supera a última vez', () => {
  assert.deepEqual(P.progUp({ w: 105, r: 4 }, { w: 100, r: 6 }), { w: true, r: false });
  assert.deepEqual(P.progUp({ w: 100, r: 7 }, { w: 100, r: 6 }), { w: false, r: true });
  assert.deepEqual(P.progUp({ w: 102.5, r: 5 }, { w: 100, r: 6 }), { w: true, r: false });
  assert.deepEqual(P.progUp({ w: 95, r: 8 }, { w: 100, r: 6 }), { w: false, r: false });
  assert.deepEqual(P.progUp({ w: null, r: 10 }, { w: null, r: 8 }), { w: false, r: true });
  assert.deepEqual(P.progUp({ w: 61.25, r: 6 }, { w: 61.25, r: 6 }), { w: false, r: false });
  assert.deepEqual(P.progUp({ w: null, r: null }, { w: 100, r: 6 }), { w: false, r: false });
  assert.deepEqual(P.progUp({ w: 100, r: 6 }, null), { w: false, r: false });
});
