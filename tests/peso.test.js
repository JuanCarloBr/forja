// Testes da tendência do peso (peso.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../peso.js');

const DIA = 86400000;
const D0 = new Date(2026, 5, 1, 8).getTime();
const em = (dia, kg) => ({ t: D0 + dia * DIA, kg });
const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} deveria ser ${b}`);
const serie = dias => dias.map((d, i) => em(d, 80 + i / 10));

test('media7: vazio', () => {
  assert.deepEqual(P.media7([]), []);
});

test('media7: ordena por t e inclui o próprio registro', () => {
  const body = [em(2, 82), em(0, 80)];
  assert.deepEqual(P.media7(body), [
    { t: D0, kg: 80, media: 80 },
    { t: D0 + 2 * DIA, kg: 82, media: 81 }
  ]);
  assert.equal(body[0].kg, 82, 'não muda a entrada');
});

test('media7: a janela é (t - 7 dias, t]', () => {
  assert.equal(P.media7([em(0, 70), em(7, 80)])[1].media, 80);
  assert.equal(P.media7([em(0, 70), { t: D0 + 7 * DIA - 1, kg: 80 }])[1].media, 75);
});

test('ritmo: exemplo do contrato', () => {
  const r = P.ritmo(serie([0, 4, 8, 12]), D0 + 12 * DIA);
  perto(r.kgSemana, 0.175);
  perto(r.pctSemana, 0.175 / 80.15 * 100);
  assert.equal(r.registros, 4);
  assert.equal(r.dias, 12);
});

test('ritmo: qualquer ordem, e peso caindo dá negativo', () => {
  const r = P.ritmo([em(8, 79.8), em(0, 80), em(12, 79.7), em(4, 79.9)], D0 + 12 * DIA);
  perto(r.kgSemana, -0.175);
  assert.ok(r.pctSemana < 0);
});

test('ritmo: menos de 10 dias ou de 4 registros não dá', () => {
  assert.equal(P.ritmo(serie([0, 3, 6, 9]), D0 + 9 * DIA), null);
  assert.equal(P.ritmo(serie([0, 6, 12]), D0 + 12 * DIA), null);
  assert.equal(P.ritmo([], D0), null);
});

test('ritmo: exatamente 10 dias já vale', () => {
  assert.equal(P.ritmo(serie([0, 3, 6, 10]), D0 + 10 * DIA).dias, 10);
});

test('ritmo: só os últimos 28 dias, sem registros do futuro', () => {
  const body = [em(-1, 200), ...serie([0, 4, 8, 12]), em(29, 200)];
  const r = P.ritmo(body, D0 + 28 * DIA);
  assert.equal(r.registros, 4);
  perto(r.kgSemana, 0.175);
});

const casos = {
  ganhar: [[-0.051, 'contrario'], [0, 'lento'], [0.099, 'lento'], [0.1, 'bom'], [0.5, 'bom'], [0.501, 'rapido']],
  perder: [[0.051, 'contrario'], [0, 'lento'], [-0.249, 'lento'], [-0.25, 'bom'], [-1, 'bom'], [-1.001, 'rapido']],
  manter: [[0, 'bom'], [0.25, 'bom'], [-0.25, 'bom'], [0.251, 'fora'], [-0.251, 'fora']]
};
for (const [objetivo, lista] of Object.entries(casos)) {
  test(`avaliar: limites de ${objetivo}`, () => {
    for (const [p, esperado] of lista) assert.equal(P.avaliar(p, objetivo), esperado, `p = ${p}`);
  });
}

test('avaliar: sem objetivo ou sem número', () => {
  for (const o of [null, undefined, '', 'outro', 'toString']) assert.equal(P.avaliar(0.2, o), null);
  for (const p of [null, undefined, NaN, '0.2']) assert.equal(P.avaliar(p, 'ganhar'), null);
});
