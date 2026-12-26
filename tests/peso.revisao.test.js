// Caso da revisão: ritmo que aparece como "0,0" não pode vir com a frase de que o peso vai no sentido
// contrário. Abaixo de 0,05% por semana, para ganhar ou perder, conta como "devagar".
// Rodar: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const P = require('../peso.js');

test('ritmo quase zero é "devagar", não "contrário"', () => {
  assert.equal(P.avaliar(-0.03, 'ganhar'), 'lento');
  assert.equal(P.avaliar(0.03, 'perder'), 'lento');
  assert.equal(P.avaliar(-0.05, 'ganhar'), 'lento');
  assert.equal(P.avaliar(0.05, 'perder'), 'lento');
});

test('passou de 0,05% no sentido contrário: avisa', () => {
  assert.equal(P.avaliar(-0.051, 'ganhar'), 'contrario');
  assert.equal(P.avaliar(0.051, 'perder'), 'contrario');
});
