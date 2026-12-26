// Testes do volume escritos só a partir do contrato "D) Séries por músculo na semana".
const test = require('node:test');
const assert = require('node:assert/strict');
const Volume = require('../volume.js');

const DIA = 86400000;
const DE = new Date(2026, 11, 20).getTime();
const ATE = DE + 7 * DIA;

const MUSCULO = { supino: 'Peito', crucifixo: 'Peito', remada: 'Costas', gemeos: 'Panturrilha', esteira: 'Cardio' };
const musculoDe = id => MUSCULO[id] || null;

const serie = (extra = {}) => ({ type: 'N', w: 50, r: 10, done: true, ...extra });
const series = (n, extra) => Array.from({ length: n }, () => serie(extra));
const ex = (exId, sets) => ({ exId, sets });
const treino = (start, ...exercises) => ({ start, exercises });
const contar = (workouts, desde = DE, ate = ATE) => Volume.seriesPorMusculo(workouts, desde, ate, musculoDe);

test('FAIXA é de 10 a 20', () => {
  assert.deepEqual(Volume.FAIXA, { min: 10, max: 20 });
});

test('MUSCULOS_FORA são Cardio, Corpo inteiro e Outro', () => {
  assert.deepEqual(Volume.MUSCULOS_FORA, ['Cardio', 'Corpo inteiro', 'Outro']);
});

test('sem treinos devolve objeto vazio', () => {
  assert.deepEqual(contar([]), {});
});

test('aquecimento não conta', () => {
  const sets = [...series(2, { type: 'W' }), ...series(3)];
  assert.deepEqual(contar([treino(DE, ex('supino', sets))]), { Peito: 3 });
});

test('outros tipos de série, ou sem type, contam', () => {
  const sets = [serie(), serie({ type: 'D' }), serie({ type: 'F' }), { w: 50, r: 10, done: true }];
  assert.deepEqual(contar([treino(DE, ex('supino', sets))]), { Peito: 4 });
});

test('done false não conta', () => {
  const sets = [...series(2, { done: false }), ...series(3)];
  assert.deepEqual(contar([treino(DE, ex('supino', sets))]), { Peito: 3 });
});

test('done ausente conta', () => {
  const sets = [{ type: 'N', w: 50, r: 10 }, { type: 'N', w: 50, r: 8 }];
  assert.deepEqual(contar([treino(DE, ex('supino', sets))]), { Peito: 2 });
});

test('treino começando exatamente em "desde" entra', () => {
  assert.deepEqual(contar([treino(DE, ex('supino', series(2)))]), { Peito: 2 });
});

test('1 ms antes de "desde" fica de fora', () => {
  assert.deepEqual(contar([treino(DE - 1, ex('supino', series(2)))]), {});
});

test('1 ms antes de "ate" entra', () => {
  assert.deepEqual(contar([treino(ATE - 1, ex('supino', series(2)))]), { Peito: 2 });
});

test('treino começando exatamente em "ate" fica de fora', () => {
  assert.deepEqual(contar([treino(ATE, ex('supino', series(2)))]), {});
});

test('soma vários treinos, exercícios e músculos', () => {
  const workouts = [
    treino(DE + DIA, ex('supino', series(4)), ex('remada', series(3))),
    treino(DE + 3 * DIA, ex('crucifixo', series(3)), ex('gemeos', series(5))),
    treino(DE + 5 * DIA, ex('supino', series(2)), ex('remada', series(3))),
    treino(DE - 7 * DIA, ex('supino', series(9))),
  ];
  assert.deepEqual(contar(workouts), { Peito: 9, Costas: 6, Panturrilha: 5 });
});

test('músculos fora da faixa também são contados', () => {
  assert.deepEqual(contar([treino(DE, ex('esteira', series(2)))]), { Cardio: 2 });
});

test('musculoDe null deixa o exercício de fora', () => {
  const workouts = [treino(DE, ex('apagado', series(5)), ex('supino', series(1)))];
  assert.deepEqual(contar(workouts), { Peito: 1 });
});

test('não altera os treinos recebidos', () => {
  const workouts = [treino(DE, ex('supino', [serie({ type: 'W' }), serie({ done: false }), serie()]))];
  const antes = structuredClone(workouts);
  contar(workouts);
  assert.deepEqual(workouts, antes);
});

test('situacao nos limites', () => {
  const casos = [[0, 'abaixo'], [9, 'abaixo'], [10, 'ok'], [11, 'ok'], [19, 'ok'], [20, 'ok'], [21, 'acima'], [40, 'acima']];
  for (const [n, esperado] of casos) assert.equal(Volume.situacao(n), esperado, `n = ${n}`);
});
