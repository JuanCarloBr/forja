// Meta de proteína pelo peso: node --test "tests/*.test.js"
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../comida.js');

const DIA = 86400000;
const AGORA = Date.UTC(2026, 11, 26, 12);
const comMetas = m => { const e = C.estadoVazio(); Object.assign(e.metas, m); return e; };

test('fatores oferecidos e o padrão', () => {
  assert.deepEqual(C.FATORES, [1.6, 1.8, 2.0, 2.2]);
  assert.equal(C.FATOR_PADRAO, 1.8);
});

test('metaProteina: arredonda de 5 em 5', () => {
  assert.equal(C.metaProteina(80, 1.8), 145);
  assert.equal(C.metaProteina(72.5, 2.2), 160);
});

test('metaProteina: sem número maior que zero não há meta', () => {
  for (const [p, f] of [[0, 1.8], [-80, 1.8], [80, 0], [80, null], [null, 1.8], [undefined, 1.8], ['80', 1.8], [80, '1.8'], [NaN, 1.8], [Infinity, 1.8]]) {
    assert.equal(C.metaProteina(p, f), null, p + ' x ' + f);
  }
});

test('pesoRecente: o mais novo até agora, em qualquer ordem, sem registros futuros', () => {
  const body = [{ t: AGORA - 10 * DIA, kg: 79 }, { t: AGORA + DIA, kg: 90 }, { t: AGORA - 2 * DIA, kg: 80 }, { t: AGORA - 30 * DIA, kg: 78 }];
  assert.deepEqual(C.pesoRecente(body, AGORA), { kg: 80, t: AGORA - 2 * DIA });
});

test('pesoRecente: limite de dias, com as duas pontas incluídas', () => {
  assert.deepEqual(C.pesoRecente([{ t: AGORA - 60 * DIA, kg: 80 }], AGORA), { kg: 80, t: AGORA - 60 * DIA });
  assert.deepEqual(C.pesoRecente([{ t: AGORA, kg: 81 }], AGORA), { kg: 81, t: AGORA });
  assert.equal(C.pesoRecente([{ t: AGORA - 60 * DIA - 1, kg: 80 }], AGORA), null);
  assert.equal(C.pesoRecente([{ t: AGORA - 8 * DIA, kg: 80 }], AGORA, 7), null);
});

test('pesoRecente: sem registros ou com registros tortos', () => {
  assert.equal(C.pesoRecente([], AGORA), null);
  assert.equal(C.pesoRecente(undefined, AGORA), null);
  assert.deepEqual(C.pesoRecente([null, { t: AGORA, kg: 0 }, { kg: 70 }, { t: AGORA - DIA, kg: 82 }], AGORA), { kg: 82, t: AGORA - DIA });
});

test('normalizar: pFator de 1 a 3 é mantido', () => {
  for (const f of [1, 1.6, 2.2, 3]) assert.equal(C.normalizar({ metas: { pFator: f } }).metas.pFator, f);
});

test('normalizar: pFator fora da faixa ou que não é número vira null', () => {
  for (const f of [0.5, 4, 0, -2, '1.8', NaN, true, {}]) assert.equal(C.normalizar({ metas: { pFator: f } }).metas.pFator, null, String(f));
});

test('diário antigo, sem pFator, carrega igual e ganha só pFator null', () => {
  const antigo = { v: 1, metas: { kcal: 2000, p: 150, c: 250, g: 70 }, meus: [{ id: 'a', nome: 'Pão', kcal: 250, p: 8, c: 50, g: 2 }],
    dias: { '2026-12-25': { almoco: [{ id: 'x', ref: 't:1', nome: 'Arroz', gramas: 100, kcal: 128, p: 2.5, c: 28, g: 0.2 }] } } };
  const esperado = JSON.parse(JSON.stringify(antigo));
  esperado.metas.pFator = null;
  assert.deepEqual(C.normalizar(antigo), esperado);
  assert.equal(C.estadoVazio().metas.pFator, null);
});

test('importar: pFator entra quando o atual está vazio e conta em metas', () => {
  const r = C.importar(C.estadoVazio(), { metas: { pFator: 2.0 } });
  assert.equal(r.estado.metas.pFator, 2.0);
  assert.equal(r.metas, 1);
});

test('importar: não troca pFator que já existe', () => {
  const r = C.importar(comMetas({ pFator: 1.6 }), { metas: { pFator: 2.2 } });
  assert.equal(r.estado.metas.pFator, 1.6);
  assert.equal(r.metas, 0);
});

test('importar: pFator inválido no arquivo é ignorado', () => {
  for (const f of [0.5, 4, '2', null]) {
    const r = C.importar(C.estadoVazio(), { metas: { pFator: f } });
    assert.equal(r.estado.metas.pFator, null, String(f));
    assert.equal(r.metas, 0);
  }
});

test('exportar e importar levam o pFator', () => {
  const r = C.importar(C.estadoVazio(), C.exportar(comMetas({ pFator: 1.8 }), 0));
  assert.equal(r.estado.metas.pFator, 1.8);
});

test('metasEfetivas: com pFator e peso recente, a proteína sai do peso', () => {
  const e = comMetas({ kcal: 2500, p: 120, c: 300, g: 70, pFator: 1.8 });
  const t = AGORA - DIA;
  assert.deepEqual(C.metasEfetivas(e, [{ t, kg: 80 }], AGORA), { kcal: 2500, p: 145, c: 300, g: 70, pAuto: { kg: 80, t, fator: 1.8 } });
  assert.equal(e.metas.p, 120, 'não altera o estado');
});

test('metasEfetivas: sem pFator ou sem peso recente vale a meta manual', () => {
  const manual = { kcal: 2500, p: 120, c: null, g: null, pAuto: null };
  const base = { kcal: 2500, p: 120 };
  assert.deepEqual(C.metasEfetivas(comMetas(base), [{ t: AGORA, kg: 80 }], AGORA), manual);
  assert.deepEqual(C.metasEfetivas(comMetas(Object.assign({ pFator: 1.8 }, base)), [{ t: AGORA - 61 * DIA, kg: 80 }], AGORA), manual);
  assert.deepEqual(C.metasEfetivas(comMetas(Object.assign({ pFator: 1.8 }, base)), undefined, AGORA), manual);
});
