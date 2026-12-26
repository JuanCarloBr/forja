// Testes da progressão de um exercício ao longo do tempo (historico.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('../historico.js');

const DIA = 86400000, AGORA = Date.UTC(2026, 11, 26, 12);
const N = (w, r) => ({ type: 'N', w, r });
const treino = (dias, sets) => ({ t: AGORA - dias * DIA, sets });
// do mais novo para o mais antigo, como exHistory devolve
const supino = [
  treino(2, [N(100, 6), N(100, 6)]),
  treino(30, [N(100, 5), N(100, 4)]),
  treino(60, [N(95, 5)]),
  treino(95, [{ type: 'W', w: 60, r: 10 }, N(90, 6), N(90, 5)]),
  treino(120, [N(85, 6)]),
  treino(180, [N(80, 6)])
];

test('melhor série: a mais pesada, no empate a com mais reps, sem aquecimento', () => {
  assert.deepEqual(H.melhorSerie([N(90, 6), N(100, 4), N(100, 5)]), { w: 100, r: 5 });
  assert.deepEqual(H.melhorSerie([{ type: 'W', w: 120, r: 3 }, N(90, 6)]), { w: 90, r: 6 });
  assert.deepEqual(H.melhorSerie([N(null, 12), N(null, 15)]), { w: 0, r: 15 }); // peso corporal
  assert.equal(H.melhorSerie([{ type: 'W', w: 60, r: 10 }]), null);
  assert.equal(H.melhorSerie([]), null);
});

test('3 meses: compara o último treino com o último feito até 3 meses atrás', () => {
  const p = H.progresso(supino, AGORA - 90 * DIA);
  assert.deepEqual([p.antes.w, p.antes.r], [90, 6]);
  assert.equal(p.antes.t, AGORA - 95 * DIA);
  assert.deepEqual([p.agora.w, p.agora.r], [100, 6]);
  assert.equal(Math.round(p.antes.e1rm), 108);
  assert.equal(Math.round(p.agora.e1rm), 120);
  assert.equal(p.treinos.length, 4); // o gráfico começa no treino da comparação
});

test('tudo: compara com o primeiro treino', () => {
  const p = H.progresso(supino, null);
  assert.deepEqual([p.antes.w, p.antes.r], [80, 6]);
  assert.equal(p.treinos.length, 6);
});

test('período maior que o histórico: começa no primeiro treino', () => {
  const p = H.progresso(supino.slice(0, 3), AGORA - 365 * DIA);
  assert.deepEqual([p.antes.w, p.antes.r], [95, 5]);
  assert.equal(p.treinos.length, 3);
});

test('um treino só: nada para comparar', () => {
  const p = H.progresso([treino(2, [N(100, 6)])], AGORA - 90 * DIA);
  assert.equal(p.antes, null);
  assert.deepEqual([p.agora.w, p.agora.r], [100, 6]);
  assert.equal(H.progresso([], null), null);
  assert.equal(H.progresso([treino(1, [{ type: 'W', w: 50, r: 10 }])], null), null);
});

test('pontos do gráfico em ordem de data: carga, reps e 1RM da melhor série', () => {
  const p = H.progresso(supino, AGORA - 90 * DIA);
  assert.deepEqual(H.pontos(p.treinos, 'carga').map(x => x.y), [90, 95, 100, 100]);
  assert.deepEqual(H.pontos(p.treinos, 'reps').map(x => x.y), [6, 5, 5, 6]);
  assert.deepEqual(H.pontos(p.treinos, '1rm').map(x => Math.round(x.y)), [108, 111, 117, 120]);
  assert.deepEqual(H.pontos(p.treinos, 'carga').map(x => x.x), [95, 60, 30, 2].map(d => AGORA - d * DIA));
});

test('peso corporal: o gráfico de carga fica vazio e o de reps funciona', () => {
  const flexao = [treino(1, [N(null, 20)]), treino(40, [N(null, 15)])];
  const p = H.progresso(flexao, null);
  assert.deepEqual(H.pontos(p.treinos, 'carga'), []);
  assert.deepEqual(H.pontos(p.treinos, 'reps').map(x => x.y), [15, 20]);
  assert.equal(p.antes.w, 0);
});
