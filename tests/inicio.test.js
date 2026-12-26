// Testes do cartão "Próximo treino" (inicio.js). Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const I = require('../inicio.js');

const R = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const w = (routineId, start) => ({ routineId, start });
const dia = (d, h = 12, m = 0) => new Date(2026, 2, d, h, m).getTime();

test('sem rotinas não há próxima', () => {
  assert.equal(I.nextRoutine([], [w('a', 1)]), null);
  assert.equal(I.nextRoutine(undefined, undefined), null);
});

test('sem histórico começa pela primeira', () => {
  assert.equal(I.nextRoutine(R, []), R[0]);
});

test('segue a ordem a partir do treino mais recente, mesmo fora de ordem na lista', () => {
  assert.equal(I.nextRoutine(R, [w('b', 20), w('a', 10)]), R[2]);
});

test('depois da última volta para a primeira', () => {
  assert.equal(I.nextRoutine(R, [w('c', 30)]), R[0]);
});

test('rotina apagada é ignorada', () => {
  assert.equal(I.nextRoutine(R, [w('a', 10), w('apagada', 99)]), R[1]);
  assert.equal(I.nextRoutine(R, [w('apagada', 99)]), R[0]);
});

test('treinos sem rotina são ignorados', () => {
  assert.equal(I.nextRoutine(R, [w('a', 10), w(null, 50), { start: 60 }]), R[1]);
});

test('última vez de uma rotina, ou null', () => {
  assert.equal(I.ultimaVez('a', [w('a', 10), w('b', 40), w('a', 30), w('a', 20)]), 30);
  assert.equal(I.ultimaVez('c', [w('a', 10)]), null);
});

test('dias contados por calendário, não por 24 horas', () => {
  assert.equal(I.diasDesde(dia(10, 8), dia(10, 23)), 0);
  assert.equal(I.diasDesde(dia(10, 23, 50), dia(11, 0, 10)), 1);
  assert.equal(I.diasDesde(dia(10, 1), dia(13, 23)), 3);
  assert.equal(I.diasDesde(new Date(2026, 1, 28, 12).getTime(), new Date(2026, 2, 1, 12).getTime()), 1);
  assert.equal(I.diasDesde(dia(12), dia(10)), 0); // relógio atrasado não vira número negativo
});

test('texto de quando foi feita', () => {
  assert.equal(I.quando(null), 'ainda não feita');
  assert.equal(I.quando(0), 'hoje');
  assert.equal(I.quando(1), 'ontem');
  assert.equal(I.quando(3), 'há 3 dias');
});
