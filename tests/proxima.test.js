// Testes da próxima série durante o descanso (proxima.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const X = require('../proxima.js');

// '.' = não feita, 'x' = feita
const ex = (...list) => list.map(str => ({ sets: [...str].map(c => ({ done: c === 'x' })) }));

test('próxima no mesmo exercício', () => {
  assert.deepEqual(X.proximaSerie(ex('x..', '..'), 0, 0), { ei: 0, si: 1 });
  assert.deepEqual(X.proximaSerie(ex('xx.'), 0, 0), { ei: 0, si: 2 });
});

test('pula para o próximo exercício', () => {
  assert.deepEqual(X.proximaSerie(ex('.x', '..'), 0, 1), { ei: 1, si: 0 });
});

test('sem nada depois, volta à primeira não marcada desde o início', () => {
  assert.deepEqual(X.proximaSerie(ex('x.', 'xx'), 1, 1), { ei: 0, si: 1 });
});

test('todas feitas: nenhuma', () => {
  assert.equal(X.proximaSerie(ex('xx', 'x'), 0, 1), null);
  assert.equal(X.proximaSerie([], 0, 0), null);
});

test('exercício sem séries é ignorado', () => {
  assert.deepEqual(X.proximaSerie(ex('x', '', '.'), 0, 0), { ei: 2, si: 0 });
  assert.equal(X.proximaSerie(ex(''), 0, 0), null);
});

test('sem série de referência: primeira não marcada', () => {
  assert.deepEqual(X.proximaSerie(ex('x.', '.'), -1, -1), { ei: 0, si: 1 });
});

test('valores digitados valem mais que a meta, campo a campo', () => {
  assert.deepEqual(X.valores({ w: null, r: null }, { w: 40, r: 8 }), { w: 40, r: 8 });
  assert.deepEqual(X.valores({ w: 45, r: null }, { w: 40, r: 8 }), { w: 45, r: 8 });
  assert.deepEqual(X.valores({ w: 0, r: 10 }, null), { w: 0, r: 10 });
  assert.deepEqual(X.valores({}, null), { w: null, r: null });
});

test('texto da linha', () => {
  const base = { nome: 'Supino reto', tipo: 'N', n: 2, carga: '40', w: 40, r: 8, pesoCorporal: false, unidade: 'kg' };
  assert.equal(X.texto(base), 'Próxima: Supino reto, série 2, 40 kg × 8');
  assert.equal(X.texto({ ...base, tipo: 'W' }), 'Próxima: Supino reto, aquecimento, 40 kg × 8');
  assert.equal(X.texto({ ...base, tipo: 'D' }), 'Próxima: Supino reto, drop set, 40 kg × 8');
  assert.equal(X.texto({ ...base, tipo: 'F' }), 'Próxima: Supino reto, série até a falha, 40 kg × 8');
  assert.equal(X.texto({ ...base, w: null }), 'Próxima: Supino reto, série 2, 8 reps');
  assert.equal(X.texto({ ...base, r: null }), 'Próxima: Supino reto, série 2, 40 kg');
  assert.equal(X.texto({ ...base, w: null, r: null }), 'Próxima: Supino reto, série 2');
});

test('texto com peso corporal: carga só aparece se houver peso extra', () => {
  const base = { nome: 'Flexão', tipo: 'N', n: 1, carga: '0', w: 0, r: 12, pesoCorporal: true, unidade: 'kg' };
  assert.equal(X.texto(base), 'Próxima: Flexão, série 1, 12 reps');
  assert.equal(X.texto({ ...base, w: 10, carga: '10' }), 'Próxima: Flexão, série 1, +10 kg × 12');
  assert.equal(X.texto({ ...base, r: 1 }), 'Próxima: Flexão, série 1, 1 rep');
});

test('texto em duas partes, para as reticências cortarem só o nome', () => {
  const base = { nome: 'Supino reto', tipo: 'N', n: 2, carga: '40', w: 40, r: 8, pesoCorporal: false, unidade: 'kg' };
  assert.deepEqual(X.partes(base), { inicio: 'Próxima: Supino reto', fim: ', série 2, 40 kg × 8' });
});
