// Testes das séries por músculo na semana (volume.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const V = require('../volume.js');

const DESDE = new Date(2026, 5, 8).getTime(); // segunda 00:00
const ATE = new Date(2026, 5, 15).getTime(); // segunda seguinte
const GRUPOS = { supino: 'Peito', crucifixo: 'Peito', remada: 'Costas', esteira: 'Cardio' };
const musculoDe = id => GRUPOS[id] || null;
const set = extra => ({ type: 'N', w: 50, r: 8, done: true, ...extra });
const treino = (start, sets, exId = 'supino') => ({ start, exercises: [{ exId, sets }] });
const conta = ws => V.seriesPorMusculo(ws, DESDE, ATE, musculoDe);

test('faixa recomendada e músculos sem avaliação', () => {
  assert.deepEqual(V.FAIXA, { min: 10, max: 20 });
  assert.deepEqual(V.MUSCULOS_FORA, ['Cardio', 'Corpo inteiro', 'Outro']);
});

test('soma as séries do mesmo músculo entre exercícios e treinos', () => {
  const ws = [
    { start: DESDE + 1000, exercises: [{ exId: 'supino', sets: [set(), set()] }, { exId: 'crucifixo', sets: [set()] }] },
    treino(DESDE + 2000, [set()], 'remada'),
    treino(DESDE + 3000, [set()]),
  ];
  assert.deepEqual(conta(ws), { Peito: 4, Costas: 1 });
});

test('aquecimento não conta', () => {
  assert.deepEqual(conta([treino(DESDE, [set({ type: 'W' }), set()])]), { Peito: 1 });
});

test('série com done false não conta; sem o campo done conta', () => {
  const semDone = { type: 'N', w: 50, r: 8 };
  assert.deepEqual(conta([treino(DESDE, [set({ done: false }), semDone])]), { Peito: 1 });
});

test('desde é inclusive e ate é exclusive', () => {
  const ws = [
    treino(DESDE - 1, [set()], 'remada'),
    treino(DESDE, [set()]),
    treino(ATE - 1, [set()]),
    treino(ATE, [set()], 'remada'),
  ];
  assert.deepEqual(conta(ws), { Peito: 2 });
});

test('exercício sem grupo (musculoDe null) fica de fora', () => {
  assert.deepEqual(conta([treino(DESDE, [set()], 'desconhecido')]), {});
});

test('músculos fora da faixa continuam sendo contados', () => {
  assert.deepEqual(conta([treino(DESDE, [set()], 'esteira')]), { Cardio: 1 });
});

test('sem séries válidas o músculo não aparece', () => {
  assert.deepEqual(conta([treino(DESDE, [set({ type: 'W' })])]), {});
  assert.deepEqual(conta([]), {});
});

test('situacao nos limites 9, 10, 20 e 21', () => {
  assert.equal(V.situacao(9), 'abaixo');
  assert.equal(V.situacao(10), 'ok');
  assert.equal(V.situacao(20), 'ok');
  assert.equal(V.situacao(21), 'acima');
});
