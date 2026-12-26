// Testes do aviso de estagnação (estagnacao.js), escritos a partir do contrato. Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../estagnacao.js');

const DIA = 86400000, INICIO = Date.UTC(2026, 9, 1, 12);
const t = n => INICIO + n * DIA; // t(1) < t(2) < ...
const N = (w, r) => ({ type: 'N', w, r });
const W = (w, r) => ({ type: 'W', w, r });
// hist a partir de listas de séries, um treino por dia, na ordem dada
const hist = (...treinos) => treinos.map((sets, i) => ({ t: t(i + 1), sets }));
// atalho: um treino de uma série por [carga, reps]
const um = (...pares) => hist(...pares.map(([w, r]) => [N(w, r)]));
const parado = (sessoes, w, r, desde) => ({ sessoes, recorde: { w, r }, desde: t(desde) });

test('contrato: três treinos sem passar de 100×6', () => {
  assert.deepEqual(E.estagnacao(um([100, 6], [100, 6], [100, 5], [100, 6])), parado(3, 100, 6, 1));
});

test('contrato: uma repetição a mais é progresso', () => {
  assert.equal(E.estagnacao(um([100, 6], [100, 7])), null);
});

test('contrato: carga maior com 1RM menor é progresso', () => {
  assert.deepEqual(E.estagnacao(um([100, 6], [102.5, 4], [102.5, 4], [102.5, 4], [102.5, 4])), parado(3, 102.5, 4, 2));
});

test('contrato: 90×10 empata o 1RM de 100×6 e não é progresso', () => {
  assert.deepEqual(E.estagnacao(um([100, 6], [100, 6], [90, 10], [100, 6], [100, 6])), parado(4, 100, 6, 1));
});

test('contrato: 1RM estimado maior é progresso mesmo com carga menor', () => {
  assert.equal(E.estagnacao(um([100, 6], [102.5, 5], [102.5, 5], [100, 8], [102.5, 5])), null);
});

test('contrato: peso corporal (sem carga) compara as repetições', () => {
  assert.deepEqual(E.estagnacao(um([null, 15], [null, 15], [null, 14], [null, 15])), parado(3, 0, 15, 1));
  assert.deepEqual(E.estagnacao(um([undefined, 15], [0, 15], [null, 14], [undefined, 15])), parado(3, 0, 15, 1));
});

test('contrato: minimo 2', () => {
  assert.deepEqual(E.estagnacao(um([100, 6], [100, 6], [100, 6]), 2), parado(2, 100, 6, 1));
});

test('minimo padrão é 3: dois treinos parados ainda não avisam', () => {
  assert.equal(E.estagnacao(um([100, 6], [100, 6], [100, 6])), null);
});

test('minimo diferente: 1 avisa cedo, 4 exige quatro treinos', () => {
  assert.deepEqual(E.estagnacao(um([100, 6], [100, 6]), 1), parado(1, 100, 6, 1));
  const quatro = um([100, 6], [100, 6], [100, 6], [100, 6]);
  assert.equal(E.estagnacao(quatro, 4), null);
  assert.deepEqual(E.estagnacao([...quatro, { t: t(5), sets: [N(100, 6)] }], 4), parado(4, 100, 6, 1));
});

test('histórico vazio ou de um treino só não avisa', () => {
  assert.equal(E.estagnacao([]), null);
  assert.equal(E.estagnacao(um([100, 6])), null);
});

test('a ordem da entrada não importa e a entrada não é alterada', () => {
  const h = um([100, 6], [102.5, 4], [102.5, 4], [102.5, 3], [102.5, 4]);
  const embaralhado = [h[3], h[0], h[4], h[2], h[1]];
  const copia = structuredClone(embaralhado);
  assert.deepEqual(E.estagnacao(embaralhado), parado(3, 102.5, 4, 2));
  assert.deepEqual(E.estagnacao([...h].reverse()), parado(3, 102.5, 4, 2)); // como exHistory devolve
  assert.deepEqual(embaralhado, copia);
});

test('aquecimento não conta, mesmo mais pesado que o recorde', () => {
  const h = hist([N(100, 6)], [W(140, 10), N(100, 6)], [N(100, 6), W(140, 10)], [W(140, 10), N(100, 5)]);
  assert.deepEqual(E.estagnacao(h), parado(3, 100, 6, 1));
});

test('treino só de aquecimento é ignorado', () => {
  const h = hist([N(100, 6)], [N(100, 6)], [W(60, 10), W(80, 5)], [N(100, 6)]);
  assert.equal(E.estagnacao(h), null);
  assert.deepEqual(E.estagnacao(h, 2), parado(2, 100, 6, 1));
  assert.equal(E.estagnacao(hist([W(60, 10)], [W(60, 10)], [W(60, 10)], [W(60, 10)])), null);
});

test('o primeiro treino VÁLIDO define o recorde', () => {
  const h = hist([W(60, 10)], [], [N(100, 6)], [N(100, 6)], [N(100, 6)], [N(100, 6)]);
  assert.deepEqual(E.estagnacao(h), parado(3, 100, 6, 3));
});

test('treino sem séries ou com séries em branco no meio não conta', () => {
  const h = hist([N(100, 6)], [], [N(100, 6)], [N(null, null)], [N(0, 0)], [N(100, 6)]);
  assert.equal(E.estagnacao(h), null);
  assert.deepEqual(E.estagnacao(h, 2), parado(2, 100, 6, 1));
});

test('série com carga e reps nulas não vira progresso', () => {
  const h = hist([N(100, 6)], [N(100, null)], [N(100, undefined), N(100, 6)], [N(null, null), N(100, 6)]);
  assert.deepEqual(E.estagnacao(h), parado(3, 100, 6, 1));
});

test('a melhor série do treino é a mais pesada, em qualquer posição', () => {
  const h = hist([N(100, 6)], [N(80, 8), N(100, 6)], [N(100, 6), N(80, 8)], [N(90, 6), N(100, 5), N(100, 6)]);
  assert.deepEqual(E.estagnacao(h), parado(3, 100, 6, 1));
});

test('o 1RM do treino olha todas as séries de trabalho, não só a melhor', () => {
  // no 2º treino a melhor série é 100×5, mas 95×8 (1RM ≈ 120,3) passa o 1RM de 100×6 (120)
  const h = hist([N(100, 6)], [N(100, 5), N(95, 8)], [N(100, 6)], [N(100, 6)], [N(100, 6)]);
  assert.deepEqual(E.estagnacao(h), parado(3, 100, 6, 2));
});

test('1RM de uma repetição é a própria carga', () => {
  // 100×1 vale 100; 90×4 vale 102 e por isso é progresso
  assert.deepEqual(E.estagnacao(um([100, 1], [90, 4], [90, 4], [90, 4], [90, 4])), parado(3, 100, 1, 2));
});

test('progresso só de 1RM muda a data, não a série do recorde', () => {
  assert.deepEqual(E.estagnacao(um([102.5, 5], [100, 8], [100, 8], [100, 8], [100, 8])), parado(3, 102.5, 5, 2));
});

test('o maior 1RM já feito continua valendo depois de subir a carga', () => {
  // 100×8 ≈ 126,7; subir para 102,5×4 é progresso (carga); 90×11 = 123 não passa de 126,7
  assert.deepEqual(E.estagnacao(um([100, 8], [102.5, 4], [90, 11], [90, 11], [90, 11])), parado(3, 102.5, 4, 2));
});

test('progresso no meio zera a contagem; recorde e desde são os do último progresso', () => {
  const antes = [[100, 6], [100, 6], [100, 6], [100, 6], [105, 6]];
  assert.equal(E.estagnacao(um(...antes)), null);
  assert.deepEqual(E.estagnacao(um(...antes, [105, 6], [105, 5], [100, 6])), parado(3, 105, 6, 5));
});

test('conta todos os treinos parados, sem limite', () => {
  assert.deepEqual(E.estagnacao(um(...Array(9).fill([100, 6]))), parado(8, 100, 6, 1));
});

test('nivel: até 4 é leve, de 5 em diante é forte', () => {
  for (const n of [2, 3, 4]) assert.equal(E.nivel(n), 'leve', 'sessoes ' + n);
  for (const n of [5, 6, 12]) assert.equal(E.nivel(n), 'forte', 'sessoes ' + n);
});
