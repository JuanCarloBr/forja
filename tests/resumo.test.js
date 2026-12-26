// Testes do resumo depois do treino (resumo.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../resumo.js');

const s = (w, r, type = 'N', extra = {}) => ({ type, w, r, done: true, ...extra });
const treino = (exercises, start = 1000, end = 61000) => ({ start, end, exercises });
const ex = (exId, ...sets) => ({ exId, sets });

test('sem anterior: totais, sem comparação', () => {
  const r = R.resumoTreino(treino([ex('a', s(100, 5), s(100, 4))]), null);
  assert.deepEqual(r, { volume: 900, series: 2, duracaoMs: 60000, volumeDeltaPct: null, seriesDelta: null, progrediu: [], recordes: [] });
});

test('com anterior: diferença de volume e de séries e onde progrediu', () => {
  const ant = treino([ex('a', s(100, 5)), ex('b', s(50, 8)), ex('c', s(20, 10))]);
  const hoje = treino([ex('a', s(105, 5)), ex('b', s(50, 9)), ex('c', s(20, 10)), ex('d', s(10, 10))]);
  const r = R.resumoTreino(hoje, ant);
  assert.equal(r.volume, 1275);
  assert.equal(r.volumeDeltaPct, 15.9); // 1275 contra 1100
  assert.equal(r.seriesDelta, 1);
  assert.deepEqual(r.progrediu, ['a', 'b']);
});

test('volume caiu: porcentagem negativa; mais reps com menos carga não é progresso', () => {
  const r = R.resumoTreino(treino([ex('a', s(80, 8))]), treino([ex('a', s(100, 8), s(100, 8))]));
  assert.equal(r.volumeDeltaPct, -60);
  assert.equal(r.seriesDelta, -1);
  assert.deepEqual(r.progrediu, []);
});

test('aquecimento não conta no volume, nas séries nem no progresso', () => {
  const ant = treino([ex('a', s(40, 10, 'W'), s(100, 5))]);
  const r = R.resumoTreino(treino([ex('a', s(60, 10, 'W'), s(100, 5))]), ant);
  assert.equal(r.volume, 500);
  assert.equal(r.series, 1);
  assert.equal(r.volumeDeltaPct, 0);
  assert.equal(r.seriesDelta, 0);
  assert.deepEqual(r.progrediu, []);
});

test('série não marcada fica de fora; série a mais compara com a última de trabalho', () => {
  const ant = treino([ex('a', s(100, 5))]);
  const solta = { type: 'N', w: 200, r: 5, done: false };
  assert.deepEqual(R.resumoTreino(treino([ex('a', s(100, 5), solta)]), ant).progrediu, []);
  assert.deepEqual(R.resumoTreino(treino([ex('a', s(100, 5), s(100, 6))]), ant).progrediu, ['a']);
});

test('anterior sem carga (peso corporal): sem porcentagem, mas reps contam', () => {
  const r = R.resumoTreino(treino([ex('a', s(null, 12))]), treino([ex('a', s(null, 10))]));
  assert.equal(r.volumeDeltaPct, null);
  assert.deepEqual(r.progrediu, ['a']);
});

test('recordes: exercícios com série marcada como recorde, sem repetir', () => {
  const hoje = treino([ex('a', s(100, 5, 'N', { pr: ['Maior peso'] }), s(100, 5, 'N', { pr: ['Maior peso'] })), ex('b', s(10, 5, 'N', { pr: [] })), ex('a', s(90, 5))]);
  assert.deepEqual(R.resumoTreino(hoje, null).recordes, ['a']);
});

test('texto para compartilhar', () => {
  const d = { nome: 'Peito', data: '25 de dezembro', duracao: '50min', volume: '1.200 kg', series: 12, recordes: ['Supino'] };
  assert.equal(R.textoResumo(d), 'Peito (25 de dezembro)\nDuração: 50min\nVolume: 1.200 kg\nSéries: 12\nRecordes: Supino\nFit Training');
  assert.doesNotMatch(R.textoResumo({ ...d, recordes: [] }), /Recordes/);
});
