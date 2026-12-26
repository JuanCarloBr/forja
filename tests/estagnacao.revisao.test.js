// Casos da revisão: fazer mais reps em alguma série numa carga já usada também é progresso (é assim que a
// progressão dupla do app sobe). Carga nova só conta se for mais pesada ou subir o 1RM estimado.
// Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../estagnacao.js');

const DIA = 86400000;
const tr = (dia, series) => ({ t: dia * DIA, sets: series.map(([w, r]) => ({ type: 'N', w, r })) });

test('progressão dupla: a 1ª série fica no máximo e as outras sobem, então não está parado', () => {
  const h = [tr(1, [[22, 10], [22, 8], [22, 7]]), tr(2, [[22, 10], [22, 9], [22, 8]]),
    tr(3, [[22, 10], [22, 10], [22, 9]]), tr(4, [[22, 10], [22, 10], [22, 10]])];
  assert.equal(E.estagnacao(h), null);
});

test('mesmas reps somadas na mesma carga por 3 treinos: parado', () => {
  const h = [tr(1, [[100, 6], [100, 6], [100, 5]]), tr(2, [[100, 6], [100, 5], [100, 5]]),
    tr(3, [[100, 6], [100, 6], [100, 5]]), tr(4, [[100, 6], [100, 6], [100, 4]])];
  assert.deepEqual(E.estagnacao(h), { sessoes: 3, recorde: { w: 100, r: 6 }, desde: DIA });
});

test('peso corporal com carga extra num treino: as reps sem carga continuam contando', () => {
  const h = [tr(1, [[null, 10]]), tr(2, [[5, 6]]), tr(3, [[null, 11]]), tr(4, [[null, 12]]), tr(5, [[null, 12]])];
  assert.equal(E.estagnacao(h), null);
});

test('trocou para uma carga mais leve e foi subindo as reps: não está parado', () => {
  const h = [tr(1, [[100, 6]]), tr(2, [[80, 10]]), tr(3, [[80, 11]]), tr(4, [[80, 12]])];
  assert.equal(E.estagnacao(h), null);
});

test('carga mais leve nova, sozinha, não é progresso', () => {
  const h = [tr(1, [[100, 6]]), tr(2, [[80, 10]]), tr(3, [[80, 10]]), tr(4, [[80, 10]])];
  assert.deepEqual(E.estagnacao(h), { sessoes: 3, recorde: { w: 100, r: 6 }, desde: DIA });
});

test('carga com casa decimal é a mesma carga', () => {
  const h = [tr(1, [[22.5, 8], [22.5, 7]]), tr(2, [[22.5, 8], [22.5, 8]]), tr(3, [[22.5, 8], [22.5, 8]]),
    tr(4, [[22.5, 8], [22.5, 8]]), tr(5, [[22.5, 8], [22.5, 8]])];
  assert.deepEqual(E.estagnacao(h), { sessoes: 3, recorde: { w: 22.5, r: 8 }, desde: 2 * DIA });
});
