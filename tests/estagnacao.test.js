const test = require('node:test');
const assert = require('node:assert');
const E = require('../estagnacao.js');

const s = (w, r, type) => ({ type, w, r });
// cada item é [carga, reps]; t = 1, 2, 3...
const hist = (...series) => series.map(([w, r], i) => ({ t: i + 1, sets: [s(w, r)] }));

test('mesma carga e reps por 3 treinos: parado desde o primeiro', () => {
  assert.deepStrictEqual(E.estagnacao(hist([100, 6], [100, 6], [100, 5], [100, 6])),
    { sessoes: 3, recorde: { w: 100, r: 6 }, desde: 1 });
});

test('uma rep a mais é progresso', () => {
  assert.strictEqual(E.estagnacao(hist([100, 6], [100, 7])), null);
});

test('carga maior vira o novo recorde e reinicia a contagem', () => {
  assert.deepStrictEqual(E.estagnacao(hist([100, 6], [102.5, 4], [102.5, 4], [102.5, 4], [102.5, 4])),
    { sessoes: 3, recorde: { w: 102.5, r: 4 }, desde: 2 });
});

test('1RM estimado igual não é progresso', () => {
  assert.deepStrictEqual(E.estagnacao(hist([100, 6], [100, 6], [90, 10], [100, 6], [100, 6])),
    { sessoes: 4, recorde: { w: 100, r: 6 }, desde: 1 });
});

test('1RM estimado maior é progresso', () => {
  assert.strictEqual(E.estagnacao(hist([100, 6], [102.5, 5], [102.5, 5], [100, 8], [102.5, 5])), null);
});

test('peso corporal (sem carga) conta pelas reps', () => {
  assert.deepStrictEqual(E.estagnacao(hist([null, 15], [null, 15], [undefined, 14], [null, 15])),
    { sessoes: 3, recorde: { w: 0, r: 15 }, desde: 1 });
});

test('minimo menor', () => {
  const h = hist([100, 6], [100, 6], [100, 6]);
  assert.strictEqual(E.estagnacao(h), null);
  assert.deepStrictEqual(E.estagnacao(h, 2), { sessoes: 2, recorde: { w: 100, r: 6 }, desde: 1 });
});

test('ordem de entrada não importa e a lista não é alterada', () => {
  const h = hist([100, 6], [102.5, 4], [102.5, 4], [102.5, 4], [102.5, 4]).reverse();
  const copia = JSON.stringify(h);
  assert.strictEqual(E.estagnacao(h).desde, 2);
  assert.strictEqual(JSON.stringify(h), copia);
});

test('aquecimento e treino sem série válida não contam', () => {
  const h = hist([100, 6], [100, 6], [100, 6]);
  h.push({ t: 4, sets: [s(200, 10, 'W')] }, { t: 5, sets: [] }, { t: 6, sets: [s(null, null)] });
  assert.strictEqual(E.estagnacao(h), null);
  h[1].sets.unshift(s(200, 10, 'W'));
  assert.strictEqual(E.estagnacao(h, 2).sessoes, 2);
});

test('sem histórico', () => {
  assert.strictEqual(E.estagnacao([]), null);
  assert.strictEqual(E.estagnacao(undefined), null);
});

test('nivel: leve abaixo de 5, forte a partir de 5', () => {
  assert.strictEqual(E.nivel(3), 'leve');
  assert.strictEqual(E.nivel(4), 'leve');
  assert.strictEqual(E.nivel(5), 'forte');
  assert.strictEqual(E.nivel(9), 'forte');
});
