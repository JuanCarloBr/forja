// Testes das metas (metas.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../metas.js');

// semana começando na segunda, como no app
function inicioSemana(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return d.getTime();
}
const agora = new Date(2026, 5, 10, 12).getTime(); // quarta-feira
const em = (mes, dia) => new Date(2026, mes, dia, 18).getTime();
const set = (w, extra) => ({ type: 'N', w, r: 5, done: true, ...extra });
const treino = (start, sets, exId = 'supino') => ({ start, exercises: [{ exId, sets }] });
const carga = { id: 'a', tipo: 'carga', exId: 'supino', alvo: 100 };
const freq = { id: 'b', tipo: 'frequencia', alvo: 3 };
const prog = (meta, ws) => M.progressoMeta(meta, ws, agora, inicioSemana);

test('carga sem histórico', () => {
  assert.deepEqual(prog(carga, []), { atual: 0, alvo: 100, pct: 0, batida: false });
});

test('carga: maior peso entre todos os treinos, só do exercício da meta', () => {
  const ws = [
    treino(em(0, 5), [set(60), set(75)]),
    { ...treino(em(2, 9), [set(70)]), routineId: 'outra' },
    treino(em(5, 8), [set(200)], 'agachamento')
  ];
  assert.deepEqual(prog(carga, ws), { atual: 75, alvo: 100, pct: 75, batida: false });
});

test('carga batida: porcentagem para em 100', () => {
  assert.deepEqual(prog(carga, [treino(em(5, 1), [set(110)])]), { atual: 110, alvo: 100, pct: 100, batida: true });
  assert.equal(prog(carga, [treino(em(5, 1), [set(100)])]).batida, true);
});

test('aquecimento, série não feita e série sem repetições não contam', () => {
  const ws = [treino(em(5, 8), [set(120, { type: 'W' }), set(130, { done: false }), set(140, { r: 0 }), set(80)])];
  assert.equal(prog(carga, ws).atual, 80);
});

test('frequência: conta os treinos desta semana', () => {
  const ws = [treino(em(5, 8), []), treino(em(5, 10), [])];
  assert.deepEqual(prog(freq, ws), { atual: 2, alvo: 3, pct: 67, batida: false });
  assert.equal(prog(freq, [...ws, treino(em(5, 9), [])]).batida, true);
});

test('frequência: semana anterior não conta', () => {
  const ws = [treino(em(5, 7), []), treino(em(5, 1), []), treino(em(5, 8), [])]; // 7/6 é domingo
  assert.equal(prog(freq, ws).atual, 1);
});
