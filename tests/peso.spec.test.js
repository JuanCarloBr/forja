// Testes da tendência do peso (peso.js), escritos só a partir do contrato. Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../peso.js');

const DIA = 86400000;
const T0 = new Date(2026, 5, 1).getTime();
const em = (dia, kg) => ({ t: T0 + dia * DIA, kg });
const hoje = dia => T0 + dia * DIA;
const perto = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg || ''} esperado ${b}, veio ${a}`);
const serie = (dias, kgs) => dias.map((d, i) => em(d, kgs[i]));

/* ---------- media7 ---------- */
test('media7: vazio', () => {
  assert.deepEqual(P.media7([]), []);
});

test('media7: um registro', () => {
  const r = P.media7([em(0, 80)]);
  assert.equal(r.length, 1);
  assert.equal(r[0].t, T0);
  assert.equal(r[0].kg, 80);
  perto(r[0].media, 80);
});

test('media7: entrada fora de ordem sai por t crescente', () => {
  const r = P.media7([em(2, 82), em(0, 80), em(1, 81)]);
  assert.deepEqual(r.map(x => x.t), [hoje(0), hoje(1), hoje(2)]);
  assert.deepEqual(r.map(x => x.kg), [80, 81, 82]);
  [80, 80.5, 81].forEach((m, i) => perto(r[i].media, m, `ponto ${i}`));
});

test('media7: exatamente 7 dias antes fica fora da janela', () => {
  const r = P.media7([em(0, 70), em(7, 80)]);
  perto(r[1].media, 80);
});

test('media7: 1 ms dentro dos 7 dias entra', () => {
  const r = P.media7([{ t: T0 + 1, kg: 70 }, em(7, 80)]);
  perto(r[1].media, 75);
});

test('media7: não olha registros posteriores', () => {
  const r = P.media7([em(0, 80), em(3, 90)]);
  perto(r[0].media, 80);
  perto(r[1].media, 85);
});

/* ---------- ritmo ---------- */
const AGORA = hoje(12);
const exemplo = serie([0, 4, 8, 12], [80.0, 80.1, 80.2, 80.3]);

test('ritmo: exemplo do contrato', () => {
  const r = P.ritmo(exemplo, AGORA);
  perto(r.kgSemana, 0.175);
  perto(r.pctSemana, 0.175 / 80.15 * 100);
  assert.equal(r.registros, 4);
  assert.equal(r.dias, 12);
});

test('ritmo: entrada fora de ordem dá o mesmo resultado', () => {
  const r = P.ritmo([exemplo[2], exemplo[0], exemplo[3], exemplo[1]], AGORA);
  perto(r.kgSemana, 0.175);
  assert.equal(r.registros, 4);
  assert.equal(r.dias, 12);
});

test('ritmo: vazio, um registro e três registros dão null', () => {
  assert.equal(P.ritmo([], AGORA), null);
  assert.equal(P.ritmo([em(12, 80)], AGORA), null);
  assert.equal(P.ritmo(serie([0, 6, 12], [80, 80.1, 80.2]), AGORA), null);
});

test('ritmo: span de 9 dias dá null', () => {
  assert.equal(P.ritmo(serie([0, 3, 6, 9], [80.0, 80.1, 80.2, 80.3]), hoje(9)), null);
});

test('ritmo: span de exatamente 10 dias vale', () => {
  const r = P.ritmo(serie([0, 3, 6, 10], [80, 80.3, 80.6, 81]), hoje(10));
  assert.ok(r);
  perto(r.kgSemana, 0.7);
  assert.equal(r.dias, 10);
});

test('ritmo: peso caindo é negativo', () => {
  const r = P.ritmo(serie([0, 4, 8, 12], [80.3, 80.2, 80.1, 80.0]), AGORA);
  perto(r.kgSemana, -0.175);
  perto(r.pctSemana, -0.175 / 80.15 * 100);
});

test('ritmo: reta de mínimos quadrados, não só primeiro e último', () => {
  // x em dias: -6,-2,2,6 (centrado); y centrado: -0,5 0,5 -0,5 0,5 → soma xy = 4, soma x² = 80 → 0,05 kg por dia
  const r = P.ritmo(serie([0, 4, 8, 12], [80, 81, 80, 81]), AGORA);
  perto(r.kgSemana, 4 / 80 * 7);
});

test('ritmo: registros fora dos 28 dias e no futuro são ignorados', () => {
  const agora = hoje(40);
  const usados = serie([28, 32, 36, 40], [80.0, 80.1, 80.2, 80.3]);
  const r = P.ritmo([em(0, 120), em(11, 60), ...usados, em(41, 200)], agora);
  perto(r.kgSemana, 0.175);
  perto(r.pctSemana, 0.175 / 80.15 * 100);
  assert.equal(r.registros, 4);
  assert.equal(r.dias, 12);
});

test('ritmo: exatamente 28 dias atrás entra; 1 ms antes fica fora', () => {
  const agora = hoje(28);
  const resto = serie([10, 20, 28], [80, 80, 80]);
  const dentro = P.ritmo([em(0, 80), ...resto], agora);
  assert.equal(dentro.registros, 4);
  assert.equal(dentro.dias, 28);
  assert.equal(P.ritmo([{ t: T0 - 1, kg: 80 }, ...resto], agora), null);
});

test('ritmo: dias é arredondado', () => {
  const body = [...serie([0, 4, 8], [80, 80, 80]), { t: hoje(12) + DIA * 0.6, kg: 80 }];
  assert.equal(P.ritmo(body, hoje(13)).dias, 13);
});

/* ---------- avaliar ---------- */
const casos = {
  ganhar: [[-1, 'contrario'], [-0.001, 'contrario'], [0, 'lento'], [0.099, 'lento'], [0.1, 'bom'],
    [0.3, 'bom'], [0.5, 'bom'], [0.501, 'rapido'], [2, 'rapido']],
  perder: [[1, 'contrario'], [0.001, 'contrario'], [0, 'lento'], [-0.249, 'lento'], [-0.25, 'bom'],
    [-0.6, 'bom'], [-1, 'bom'], [-1.001, 'rapido'], [-2, 'rapido']],
  manter: [[0, 'bom'], [0.25, 'bom'], [-0.25, 'bom'], [0.251, 'fora'], [-0.251, 'fora'], [2, 'fora'], [-2, 'fora']]
};

for (const [objetivo, lista] of Object.entries(casos)) {
  test(`avaliar: limites de ${objetivo}`, () => {
    for (const [p, esperado] of lista) assert.equal(P.avaliar(p, objetivo), esperado, `${objetivo} ${p}`);
  });
}

test('avaliar: objetivo ausente ou desconhecido dá null', () => {
  for (const o of [undefined, null, '', 'secar']) assert.equal(P.avaliar(0.3, o), null, String(o));
});

test('avaliar: ritmo não numérico dá null', () => {
  for (const o of ['ganhar', 'perder', 'manter'])
    for (const p of [undefined, null, NaN, '0.3']) assert.equal(P.avaliar(p, o), null, `${o} ${String(p)}`);
});
